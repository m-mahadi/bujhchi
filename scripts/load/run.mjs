// Block 40 — launch-readiness load driver.
//
// A dependency-free (Node 20+ built-in fetch) HTTP load generator for the three
// July-23 spike scenarios named in design/10 and 13-system-architecture.md §"Before
// paid launch": join-code spikes, deadline upload bursts, and released-feedback
// signed-URL fetch bursts. It fires a fixed number of requests at a target
// concurrency and reports a status histogram + latency percentiles + throughput.
//
// This is a STAGING tool. It deliberately does not run against local CI (no Docker
// Supabase here) and is not wired into `pnpm test`. Run it from an operator box that
// can reach a provisioned staging deployment, with real bearer tokens minted for the
// seeded actors. See docs/runbooks/launch-readiness.md (Gate 13) for the procedure
// and pass/fail thresholds.
//
// Usage:
//   BASE_URL=https://staging.example node scripts/load/run.mjs <scenario> [options]
//
// Scenarios:
//   join-spike      POST /api/v1/enrollments/join          (1000 students / 60s)
//   upload-burst    POST /api/v1/uploads/initiate          (deadline upload burst)
//   signed-url      GET  /api/v1/evidence/answer-images/:id (released-feedback burst)
//
// Options (env or --flag=value):
//   --count=N           total requests to send                 (default 1000)
//   --concurrency=N     in-flight requests                      (default 100)
//   --tokens=path.json  JSON array of bearer tokens to rotate   (required for auth scenarios)
//   --targets=path.json JSON array of per-request bodies/ids    (scenario-specific)
//   --timeout=ms        per-request timeout                     (default 15000)
//
// Exit code is non-zero if any request errored, returned >= 500, or returned an
// unexpected 4xx. 429 is allowed so operators can intentionally probe rate-limit
// ceilings without the driver itself failing.

const args = process.argv.slice(2);
const scenario = args.find((a) => !a.startsWith("--"));

function opt(name, fallback) {
  const flag = args.find((a) => a.startsWith(`--${name}=`));
  if (flag) return flag.slice(name.length + 3);
  const env = process.env[name.toUpperCase().replace(/-/g, "_")];
  return env ?? fallback;
}

const BASE_URL = (process.env.BASE_URL ?? "").replace(/\/$/, "");
const COUNT = Number(opt("count", 1000));
const CONCURRENCY = Number(opt("concurrency", 100));
const TIMEOUT_MS = Number(opt("timeout", 15000));
const TOKENS_PATH = opt("tokens", "");
const TARGETS_PATH = opt("targets", "");

const SCENARIOS = {
  "join-spike": {
    method: "POST",
    auth: true,
    targetsRequired: true,
    path: () => "/api/v1/enrollments/join",
    // targets file: [{ join_code: "ABCD234XYZ" }, ...]
    body: (t) => JSON.stringify(t ?? {}),
  },
  "upload-burst": {
    method: "POST",
    auth: true,
    targetsRequired: true,
    // targets file: [{ submission_answer_id, page_count }, ...]
    path: () => "/api/v1/uploads/initiate",
    body: (t) => JSON.stringify(t ?? { page_count: 1 }),
  },
  "signed-url": {
    method: "GET",
    auth: true,
    targetsRequired: true,
    // targets file: [{ answer_image_id }, ...]
    path: (t) => `/api/v1/evidence/answer-images/${t?.answer_image_id ?? ""}`,
    body: () => undefined,
  },
};

function die(msg) {
  console.error(`load: ${msg}`);
  process.exit(2);
}

async function readJson(path) {
  if (!path) return [];
  const fs = await import("node:fs/promises");
  return JSON.parse(await fs.readFile(path, "utf8"));
}

function positiveInteger(name, value) {
  if (!Number.isInteger(value) || value <= 0) {
    die(`${name} must be a positive integer`);
  }
  return value;
}

function assertArray(name, value) {
  if (!Array.isArray(value)) {
    die(`${name} must be a JSON array`);
  }
  return value;
}

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return sorted[idx];
}

async function main() {
  if (!scenario || !SCENARIOS[scenario]) {
    die(`unknown scenario "${scenario ?? ""}". Use one of: ${Object.keys(SCENARIOS).join(", ")}`);
  }
  if (!BASE_URL) die("BASE_URL env is required (e.g. https://staging.example)");
  positiveInteger("count", COUNT);
  positiveInteger("concurrency", CONCURRENCY);
  positiveInteger("timeout", TIMEOUT_MS);

  const spec = SCENARIOS[scenario];
  const tokens = assertArray("tokens", await readJson(TOKENS_PATH));
  const targets = assertArray("targets", await readJson(TARGETS_PATH));
  if (spec.auth && tokens.length === 0) {
    die(`scenario "${scenario}" needs --tokens=<json array of bearer tokens>`);
  }
  if (spec.targetsRequired && targets.length === 0) {
    die(`scenario "${scenario}" needs --targets=<json array of request targets>`);
  }

  const latencies = [];
  const statusHist = new Map();
  let errors = 0;
  let sent = 0;

  const started = Date.now();

  async function fireOne(i) {
    const token = tokens.length ? tokens[i % tokens.length] : undefined;
    const target = targets.length ? targets[i % targets.length] : undefined;
    const url = BASE_URL + spec.path(target);
    const headers = { "content-type": "application/json" };
    if (token) headers.authorization = `Bearer ${token}`;
    const init = { method: spec.method, headers, signal: AbortSignal.timeout(TIMEOUT_MS) };
    const body = spec.body(target);
    if (body !== undefined && spec.method !== "GET") init.body = body;

    const t0 = performance.now();
    try {
      const res = await fetch(url, init);
      // Drain body so the socket frees up promptly.
      await res.arrayBuffer().catch(() => {});
      latencies.push(performance.now() - t0);
      statusHist.set(res.status, (statusHist.get(res.status) ?? 0) + 1);
      if (res.status >= 500 || (res.status >= 400 && res.status !== 429)) {
        errors += 1;
      }
    } catch {
      latencies.push(performance.now() - t0);
      errors += 1;
      statusHist.set("network_error", (statusHist.get("network_error") ?? 0) + 1);
    }
  }

  // Bounded-concurrency worker pool.
  let next = 0;
  async function worker() {
    while (next < COUNT) {
      const i = next++;
      sent += 1;
      await fireOne(i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, COUNT) }, worker));

  const elapsedMs = Date.now() - started;
  const sorted = latencies.slice().sort((a, b) => a - b);
  const rps = (sent / elapsedMs) * 1000;

  console.log(`\nscenario:     ${scenario}`);
  console.log(`base_url:     ${BASE_URL}`);
  console.log(`sent:         ${sent} @ concurrency ${CONCURRENCY}`);
  console.log(`elapsed:      ${(elapsedMs / 1000).toFixed(2)}s`);
  console.log(`throughput:   ${rps.toFixed(1)} req/s`);
  console.log(`latency p50:  ${percentile(sorted, 50).toFixed(0)}ms`);
  console.log(`latency p95:  ${percentile(sorted, 95).toFixed(0)}ms`);
  console.log(`latency p99:  ${percentile(sorted, 99).toFixed(0)}ms`);
  console.log(`latency max:  ${(sorted[sorted.length - 1] ?? 0).toFixed(0)}ms`);
  console.log(`status histogram:`);
  for (const [status, n] of [...statusHist.entries()].sort()) {
    console.log(`  ${status}: ${n}`);
  }
  console.log(`errors (network, >=500, unexpected 4xx): ${errors}`);

  process.exit(errors > 0 ? 1 : 0);
}

main().catch((e) => die(e?.message ?? String(e)));
