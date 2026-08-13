// One-off: semantically verify every question <-> mark-scheme pairing via Vertex
// Gemini, and write verdicts to a JSON file. Two-stage (flash-lite, then flash to
// confirm anything flagged bad) so we only ever disable on model agreement.
//
// Auth: Google ADC (application_default_credentials.json, authorized_user).
// Supabase: service key parsed from apps/worker/.env. Reads only; the disable
// step is applied separately from the verdicts file.
//
// Usage: node scripts/verify-ms-alignment.mjs [limit]
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const PROJECT = "bujhchi";
const LOCATION = "global";
const VERTEX_HOST = "aiplatform.googleapis.com";
// flash-lite only — it is accurate here and cheap; flash ignored the JSON
// schema (returned prose) and would run the budget dry. The second pass is the
// same cheap model at a higher temperature, used purely to rescue borderline
// false positives before we disable.
const STAGE1_MODEL = "gemini-2.5-flash-lite";
const STAGE2_MODEL = "gemini-2.5-flash-lite";
const CONCURRENCY = 32;
const MAX_CHARS = 2800;
const OUT_FILE = resolve("scripts/ms-alignment-verdicts.json");
const HARD_LIMIT = process.argv[2] ? Number(process.argv[2]) : Infinity;

// Rough Vertex pricing (USD per 1M tokens) for budget tracking only.
const PRICE = {
  "gemini-2.5-flash-lite": { in: 0.1, out: 0.4 },
  "gemini-2.5-flash": { in: 0.3, out: 2.5 },
};

// ---------- env ----------
function parseEnv(path) {
  const out = {};
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  return out;
}
const env = parseEnv(resolve("apps/worker/.env"));
const SUPABASE_URL = env.SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_KEY = env.SUPABASE_SERVICE_ROLE_KEY;
if (!SUPABASE_URL || !SERVICE_KEY) throw new Error("Missing Supabase env in apps/worker/.env");

// ---------- Google token via ADC refresh ----------
const adcPath = resolve(process.env.APPDATA || "", "gcloud/application_default_credentials.json");
const adc = JSON.parse(readFileSync(adcPath, "utf8"));
let cachedToken = null;
let tokenExpiry = 0;
async function getToken() {
  if (cachedToken && Date.now() < tokenExpiry - 60000) return cachedToken;
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: adc.client_id,
      client_secret: adc.client_secret,
      refresh_token: adc.refresh_token,
      grant_type: "refresh_token",
    }),
  });
  if (!res.ok) throw new Error(`token refresh failed ${res.status}: ${await res.text()}`);
  const json = await res.json();
  cachedToken = json.access_token;
  tokenExpiry = Date.now() + (json.expires_in || 3599) * 1000;
  return cachedToken;
}

// ---------- Supabase REST ----------
async function fetchCandidates() {
  const rows = [];
  const pageSize = 1000;
  for (let offset = 0; ; offset += pageSize) {
    const url =
      `${SUPABASE_URL}/rest/v1/question_bank_questions` +
      `?select=id,question_text,mark_scheme_text,has_diagram,status,source_meta` +
      `&or=(status.eq.active,and(status.eq.disabled,source_meta->>disabled_reason.eq.ms_misaligned))` +
      `&order=id&limit=${pageSize}&offset=${offset}`;
    const res = await fetch(url, {
      headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` },
    });
    if (!res.ok) throw new Error(`supabase fetch ${res.status}: ${await res.text()}`);
    const page = await res.json();
    rows.push(...page);
    if (page.length < pageSize || rows.length >= HARD_LIMIT) break;
  }
  return rows.slice(0, HARD_LIMIT);
}

// ---------- Vertex ----------
const SYSTEM = `You verify whether an exam MARK SCHEME is the official answer key for its QUESTION.
Mark schemes are terse and use marking codes (B1, M1, A1, ECF, oe, cao, AO1). They may cover several sub-parts (a),(b),(c).
A question may reference a diagram/figure/table not shown to you — never penalise missing diagrams or images.
Judge ONLY whether the mark scheme corresponds to THIS question (same sub-parts, topic, quantities, and answers).
Return STRICT JSON: {"verdict": one of "match"|"mismatch"|"not_markscheme"|"garbled", "confidence": 0..1, "reason": "<=12 words"}.
- match: the mark scheme plausibly answers this exact question.
- mismatch: the mark scheme is clearly for a DIFFERENT question (different topic/parts/answers).
- not_markscheme: it is generic front-matter/instructions/grade boundaries, not an answer key.
- garbled: unreadable OCR fragments, near-empty, or structurally broken beyond use.
When genuinely unsure, prefer "match".`;

const RESPONSE_SCHEMA = {
  type: "object",
  properties: {
    verdict: { type: "string", enum: ["match", "mismatch", "not_markscheme", "garbled"] },
    confidence: { type: "number" },
    reason: { type: "string" },
  },
  required: ["verdict", "confidence", "reason"],
};

const cost = { in: 0, out: 0, calls: 0 };
function addCost(model, usage) {
  const p = PRICE[model];
  const i = usage?.promptTokenCount || 0;
  const o = usage?.candidatesTokenCount || 0;
  cost.in += (i / 1e6) * p.in;
  cost.out += (o / 1e6) * p.out;
  cost.calls += 1;
}
function usd() {
  return (cost.in + cost.out).toFixed(3);
}

async function classify(model, row, temperature = 0) {
  const q = (row.question_text || "").slice(0, MAX_CHARS);
  const ms = (row.mark_scheme_text || "").slice(0, MAX_CHARS);
  const label = row.source_meta?.question_label || "?";
  const body = {
    systemInstruction: { parts: [{ text: SYSTEM }] },
    contents: [
      {
        role: "user",
        parts: [
          {
            text: `QUESTION (label ${label}${row.has_diagram ? ", has diagram" : ""}):\n${q}\n\n---\nMARK SCHEME:\n${ms}`,
          },
        ],
      },
    ],
    generationConfig: {
      temperature,
      maxOutputTokens: 160,
      responseMimeType: "application/json",
      responseSchema: RESPONSE_SCHEMA,
    },
  };
  const url = `https://${VERTEX_HOST}/v1/projects/${PROJECT}/locations/${LOCATION}/publishers/google/models/${model}:generateContent`;
  let lastErr;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      const token = await getToken();
      const res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
      });
      const text = await res.text();
      if (res.status === 429 || res.status >= 500) throw new Error(`retryable ${res.status}`);
      if (!res.ok) throw new Error(`vertex ${res.status}: ${text.slice(0, 300)}`);
      const json = JSON.parse(text);
      addCost(model, json.usageMetadata);
      const out = (json.candidates?.[0]?.content?.parts ?? [])
        .map((p) => p.text ?? "")
        .join("")
        .trim();
      return JSON.parse(out);
    } catch (e) {
      lastErr = e;
      await new Promise((r) => setTimeout(r, 400 * 2 ** attempt + Math.random() * 300));
    }
  }
  return { verdict: "error", confidence: 0, reason: String(lastErr).slice(0, 80) };
}

const BAD = new Set(["mismatch", "not_markscheme", "garbled"]);

async function pool(items, n, fn) {
  let i = 0;
  let done = 0;
  const workers = Array.from({ length: n }, async () => {
    while (i < items.length) {
      const idx = i++;
      await fn(items[idx], idx);
      done += 1;
      if (done % 200 === 0) {
        process.stdout.write(`  ...${done}/${items.length}  ($${usd()})\n`);
      }
    }
  });
  await Promise.all(workers);
}

// ---------- run ----------
console.log("Fetching candidates...");
const rows = await fetchCandidates();
console.log(`Candidates: ${rows.length}`);

console.log(`Stage 1 (${STAGE1_MODEL}, ${CONCURRENCY} workers)...`);
const verdicts = new Map();
await pool(rows, CONCURRENCY, async (row) => {
  verdicts.set(row.id, { stage1: await classify(STAGE1_MODEL, row) });
});

const flagged = rows.filter((r) => BAD.has(verdicts.get(r.id).stage1.verdict));
console.log(`Stage 1 flagged ${flagged.length} as suspect. Confirming (flash-lite t=0.5)...`);
await pool(flagged, CONCURRENCY, async (row) => {
  verdicts.get(row.id).stage2 = await classify(STAGE2_MODEL, row, 0.5);
});

// final decision: bad only if stage1 bad AND stage2 also bad (agreement)
const results = rows.map((r) => {
  const v = verdicts.get(r.id);
  const s1 = v.stage1.verdict;
  const s2 = v.stage2?.verdict;
  const stage1Bad = BAD.has(s1);
  const bothBad = stage1Bad && s2 !== undefined && BAD.has(s2);
  return {
    id: r.id,
    label: r.source_meta?.question_label,
    subject: r.source_meta?.subject,
    status: r.status,
    s1,
    s1_reason: v.stage1.reason,
    s2: s2 ?? null,
    s2_reason: v.stage2?.reason ?? null,
    stage1Bad,
    bothBad,
  };
});

const stage1BadRows = results.filter((r) => r.stage1Bad);
const bothBadRows = results.filter((r) => r.bothBad);
const rescued = results.filter((r) => r.stage1Bad && !r.bothBad);
writeFileSync(OUT_FILE, JSON.stringify({ generatedAt: new Date().toISOString(), cost, results }, null, 2));

const byVerdict = {};
for (const r of results) byVerdict[r.s1] = (byVerdict[r.s1] || 0) + 1;
const pct = (n) => `${((n / results.length) * 100).toFixed(1)}%`;
console.log("\n=== DONE ===");
console.log(`candidates: ${results.length}`);
console.log("stage1 verdict spread:", byVerdict);
console.log(`stage1 flagged bad:        ${stage1BadRows.length} (${pct(stage1BadRows.length)})`);
console.log(`both passes agree bad:     ${bothBadRows.length} (${pct(bothBadRows.length)})  <- conservative disable`);
console.log(`rescued by 2nd pass:       ${rescued.length}`);
console.log(`calls=${cost.calls}  est cost=$${usd()}`);
console.log(`verdicts written to ${OUT_FILE}`);
console.log("\nSample (both-agree) disables:");
for (const r of bothBadRows.slice(0, 20)) {
  console.log(`  ${r.subject} ${r.label}: ${r.s1}/${r.s2} — ${r.s2_reason || r.s1_reason}`);
}
