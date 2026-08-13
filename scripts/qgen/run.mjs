// Orchestrator: the full self-healing pipeline.
//   fetch sources -> generate -> harness (solver+diagram+validate)
//   -> regenerate REJECTED items with their errors as corrections (<= MAX_ATTEMPTS)
//   -> independent gate (verify.mjs) -> production set (ready + gate pass).
//
// Env: PROVIDER (vertex|deepseek), LIMIT, MAX_ATTEMPTS, GATE_PROVIDER.
// Usage: node scripts/qgen/run.mjs [--limit N]
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";

const PROVIDER = process.env.PROVIDER || "vertex";
const LIMIT = process.argv.includes("--limit") ? Number(process.argv[process.argv.indexOf("--limit") + 1]) : 8;
const MAX_ATTEMPTS = Number(process.env.MAX_ATTEMPTS) || 3;
const MAX_CHARS = 3200;
const STEM_MODEL = process.env.STEM_MODEL || "gemini-2.5-pro";
const LIB_IMAGE_CAP = Number(process.env.LIB_IMAGE_CAP) || 60; // max questions allowed to need a hand-made image
const ENGLISH = new Set(["English Language", "English Language B", "English Literature"]);
const DIR = "scripts/qgen";
const TAG = process.env.RUN_TAG || "run";
const P = (suffix) => resolve(`${DIR}/_${TAG}_${suffix}`);

function parseEnv(p) { const o = {}; for (const l of readFileSync(p, "utf8").split(/\r?\n/)) { const m = l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/); if (m) o[m[1]] = m[2].replace(/^["']|["']$/g, ""); } return o; }
const env = parseEnv(resolve("apps/worker/.env"));
const SUPA = env.SUPABASE_URL, KEY = env.SUPABASE_SERVICE_ROLE_KEY;
const SB = { apikey: KEY, Authorization: `Bearer ${KEY}` };
const SYSTEM = readFileSync(resolve(`${DIR}/system-prompt.txt`), "utf8");
const adc = () => JSON.parse(readFileSync(resolve(process.env.APPDATA || "", "gcloud/application_default_credentials.json"), "utf8"));
let vtok = null, vexp = 0;
async function vtoken() { if (vtok && Date.now() < vexp - 60000) return vtok; const a = adc(); const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: a.client_id, client_secret: a.client_secret, refresh_token: a.refresh_token, grant_type: "refresh_token" }) }); const j = await r.json(); vtok = j.access_token; vexp = Date.now() + (j.expires_in || 3599) * 1000; return vtok; }

async function callModel(user, isEnglish) {
  if (PROVIDER === "deepseek") {
    const res = await fetch("https://api.deepseek.com/chat/completions", { method: "POST", headers: { "content-type": "application/json", Authorization: `Bearer ${env.DEEPSEEK_API_KEY || process.env.DEEPSEEK_API_KEY}` }, body: JSON.stringify({ model: process.env.DEEPSEEK_MODEL || "deepseek-chat", temperature: 0.8, response_format: { type: "json_object" }, messages: [{ role: "system", content: SYSTEM }, { role: "user", content: user }] }) });
    const t = await res.text(); if (!res.ok) throw new Error(`deepseek ${res.status}: ${t.slice(0, 150)}`);
    return JSON.parse(JSON.parse(t).choices[0].message.content);
  }
  const model = isEnglish ? "gemini-3.5-flash" : STEM_MODEL;
  const body = { systemInstruction: { parts: [{ text: SYSTEM }] }, contents: [{ role: "user", parts: [{ text: user }] }], generationConfig: { temperature: 0.85, maxOutputTokens: 22000, responseMimeType: "application/json" } };
  const res = await fetch(`https://aiplatform.googleapis.com/v1/projects/bujhchi/locations/global/publishers/google/models/${model}:generateContent`, { method: "POST", headers: { "content-type": "application/json", Authorization: `Bearer ${await vtoken()}` }, body: JSON.stringify(body) });
  const t = await res.text(); if (!res.ok) throw new Error(`vertex ${res.status}: ${t.slice(0, 150)}`);
  return JSON.parse((JSON.parse(t).candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? "").join("").trim());
}

function buildUser(s, correction) {
  return `BOARD/SUBJECT: ${s.board} ${s.subject}\nTOPIC: ${s.topic_name}\nTOTAL MARKS (new question must total exactly this): ${s.max_marks}\nORIGINAL HAS DIAGRAM: ${s.has_diagram}\n\nORIGINAL QUESTION:\n${(s.question_text || "").slice(0, MAX_CHARS)}\n\nORIGINAL MARK SCHEME:\n${(s.mark_scheme_text || "").slice(0, MAX_CHARS)}${correction ? `\n\nYOUR PREVIOUS ATTEMPT WAS REJECTED. FIX EXACTLY THESE PROBLEMS and return corrected JSON: ${correction}` : ""}`;
}

async function genItem(s, correction) {
  const it = await callModel(buildUser(s, correction), ENGLISH.has(s.subject));
  it.subject = s.subject; it.topic = s.topic_name; it.max_marks = s.max_marks; it._src_id = s.id;
  return it;
}

async function fetchSources(n) {
  const probes = [["Physics", true], ["Physics", false], ["Chemistry", false], ["Chemistry", true], ["Biology", false], ["Mathematics", false], ["Mathematics", true], ["Further Mathematics", false], ["Further Pure Mathematics", false], ["English Language B", false]];
  const sel = "id,board,subject,topic_id,max_marks,has_diagram,question_text,mark_scheme_text";
  const rows = [];
  for (const [sub, dia] of probes) { if (rows.length >= n) break; const r = await fetch(`${SUPA}/rest/v1/question_bank_questions?select=${sel}&status=eq.active&subject=eq.${encodeURIComponent(sub)}&has_diagram=is.${dia}&limit=1`, { headers: SB }); const row = (await r.json())[0]; if (!row) continue; const tr = await fetch(`${SUPA}/rest/v1/question_bank_topics?select=topic_name&id=eq.${row.topic_id}`, { headers: SB }); row.topic_name = (await tr.json())[0]?.topic_name || ""; rows.push(row); }
  return rows.slice(0, n);
}

function harness(items) {
  writeFileSync(P("raw.json"), JSON.stringify({ items }, null, 2));
  const r = spawnSync("py", [resolve(`${DIR}/harness.py`), P("raw.json"), P("final.json")], { encoding: "utf8" });
  if (r.status !== 0) throw new Error("harness failed: " + (r.stderr || r.stdout));
  process.stdout.write("  " + r.stdout.trim().split("\n")[0] + "\n");
  return JSON.parse(readFileSync(P("final.json"), "utf8")).results;
}

// ---- run ----
console.log(`Provider ${PROVIDER}. Fetching ${LIMIT} sources...`);
const sources = await fetchSources(LIMIT);
const bySrc = new Map(sources.map((s) => [s.id, s]));
let items = [];
for (const s of sources) { try { items.push(await genItem(s)); process.stdout.write("."); } catch (e) { items.push({ subject: s.subject, _src_id: s.id, error: String(e).slice(0, 80) }); process.stdout.write("x"); } }
process.stdout.write("\n");

function gate(results) {
  writeFileSync(P("final.json"), JSON.stringify({ results }, null, 2));
  const v = spawnSync("node", [resolve(`${DIR}/verify.mjs`), P("final.json"), P("verified.json")], { encoding: "utf8", env: process.env });
  if (v.stdout) process.stdout.write("  " + v.stdout.trim().split("\n").filter((l) => l.includes("verdicts") || l.includes("PRODUCTION")).join(" | ") + "\n");
  if (v.status !== 0) { console.log("  gate err:", (v.stderr || "").slice(0, 200)); return results; }
  return JSON.parse(readFileSync(P("verified.json"), "utf8")).results;
}

// each attempt: harness (solver/diagram/validate) -> gate (concept/quality);
// anything harness-rejected OR gate fix/fail is regenerated with the exact
// reason as a correction, until everything ready is gate-pass or attempts run out.
let results = gate(harness(items));
for (let attempt = 2; attempt <= MAX_ATTEMPTS; attempt++) {
  const redo = results
    .map((r, i) => ({ r, i }))
    .filter(({ r }) => r.status === "rejected" || (r.status === "ready" && r.gate && r.gate.verdict !== "pass"));
  // enforce the library-image cap: any pending-image item beyond the cap must
  // be rewritten to not need a hand-made image
  const overCap = results.map((r, i) => ({ r, i })).filter(({ r }) => r.status === "pending_library_image").slice(LIB_IMAGE_CAP);
  const NO_IMG = "Do NOT use a library image (set needs_library_image=false, diagram suitable or none). Rewrite the question on the same skill so it needs NO pictorial illustration -- use text/data only or a supported renderable diagram.";
  for (const { i } of overCap) redo.push({ r: { _noimg: true }, i });
  if (!redo.length) break;
  console.log(`Attempt ${attempt}: regenerating ${redo.length} (rejects + gate fails + ${overCap.length} over image-cap)...`);
  for (const { r, i } of redo) {
    const s = bySrc.get(items[i]._src_id);
    if (!s) continue;
    const reason = r._noimg ? NO_IMG : r.status === "rejected" ? (r.validation.problems || []).join("; ") : `An examiner rejected the previous version: ${r.gate.reason}`;
    try { items[i] = await genItem(s, reason); } catch (e) { items[i].error = String(e).slice(0, 80); }
  }
  results = gate(harness(items));
}

writeFileSync(P("final.json"), JSON.stringify({ results }, null, 2));
const prod = results.filter((r) => r.production_ready).length;
const pend = results.filter((r) => r.status === "pending_library_image").length;
const bad = results.filter((r) => r.status === "rejected" || (r.status === "ready" && r.gate?.verdict !== "pass")).length;
console.log(`\n=== FINAL: ${prod} production-ready, ${pend} pending-image, ${bad} unresolved (of ${results.length}) ===`);
