// Apply the semantic verification verdicts: disable rows whose mark scheme does
// not correspond to its question, and re-activate heuristic-flagged rows that
// the semantic check cleared. Status-only PATCH (preserves source_meta).
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

function parseEnv(p) {
  const o = {};
  for (const l of readFileSync(p, "utf8").split(/\r?\n/)) {
    const m = l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) o[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  return o;
}
const env = parseEnv(resolve("apps/worker/.env"));
const URL = env.SUPABASE_URL, KEY = env.SUPABASE_SERVICE_ROLE_KEY;
const H = { apikey: KEY, Authorization: `Bearer ${KEY}`, "content-type": "application/json", Prefer: "return=minimal" };

const data = JSON.parse(readFileSync(resolve("scripts/ms-alignment-verdicts.json"), "utf8"));
const toDisable = data.results.filter((r) => r.finalBad && r.status === "active").map((r) => r.id);
const toActivate = data.results.filter((r) => !r.finalBad && r.status === "disabled").map((r) => r.id);
const APPLY = process.argv[2] === "--apply";

console.log(`to DISABLE (active -> disabled): ${toDisable.length}`);
console.log(`to RE-ACTIVATE (disabled -> active): ${toActivate.length}`);
if (!APPLY) {
  console.log("\nDRY RUN. Re-run with --apply to write changes.");
  process.exit(0);
}

async function patchChunk(ids, body) {
  for (let i = 0; i < ids.length; i += 100) {
    const chunk = ids.slice(i, i + 100);
    const url = `${URL}/rest/v1/question_bank_questions?id=in.(${chunk.join(",")})`;
    const res = await fetch(url, { method: "PATCH", headers: H, body: JSON.stringify(body) });
    if (!res.ok) throw new Error(`PATCH ${res.status}: ${(await res.text()).slice(0, 200)}`);
    process.stdout.write(`  ...${Math.min(i + 100, ids.length)}/${ids.length}\n`);
  }
}

console.log("\nDisabling...");
await patchChunk(toDisable, { status: "disabled", updated_at: new Date().toISOString() });
console.log("Re-activating...");
await patchChunk(toActivate, { status: "active", updated_at: new Date().toISOString() });
console.log("\nDONE applying status changes.");
