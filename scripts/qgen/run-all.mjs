// FULL-BANK generation. Allocates ~TARGET questions across every topic in
// proportion to the past-paper bank, generates originals (Flash) -> solver
// (sympy) -> independent gate (Pro), self-healing until production-ready, and
// inserts results into question_bank_questions tagged origin=generated,
// status=generated (staged, NOT live). Hard budget cap; resumable (skips
// sources already generated). Library-image questions are staged with a brief
// for the ChatGPT image flow.
//
// Env: TARGET (2500), BUDGET_USD (40), STEM_MODEL, MAX_ATTEMPTS, FLOOR.
import { readFileSync, writeFileSync, appendFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";

const TARGET = Number(process.env.TARGET) || 2500;
const BUDGET_USD = Number(process.env.BUDGET_USD) || 40;
const FLOOR = Number(process.env.FLOOR) || 6;       // min questions per topic
const CAPPER = Number(process.env.CAPPER) || 45;    // max per topic
const STEM_MODEL = process.env.STEM_MODEL || "gemini-3.5-flash";
const GATE_MODEL = "gemini-2.5-pro";
const MAX_ATTEMPTS = Number(process.env.MAX_ATTEMPTS) || 2;
const LIB_IMAGE_CAP = Number(process.env.LIB_IMAGE_CAP) || 60;
const DIR = "scripts/qgen";
const MAX_CHARS = 3200;
const CONC = Number(process.env.CONCURRENCY) || 32; // parallel model calls
const CHUNK = Number(process.env.CHUNK) || 48;       // sources per harness round
const ENGLISH = new Set(["English Language", "English Language B", "English Literature"]);
const PROGRESS = resolve(`${DIR}/run-all-progress.log`);

// pricing (USD per 1M tokens) — for the budget cap
const PRICE = { "gemini-3.5-flash": { i: 0.3, o: 2.5 }, "gemini-2.5-flash": { i: 0.3, o: 2.5 }, "gemini-2.5-pro": { i: 1.25, o: 10 } };
let spent = 0, genTok = 0, gateTok = 0, made = 0, libCount = 0;

function pe(p) { const o = {}; for (const l of readFileSync(p, "utf8").split(/\r?\n/)) { const m = l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/); if (m) o[m[1]] = m[2].replace(/^["']|["']$/g, ""); } return o; }
const env = pe(resolve("apps/worker/.env"));
const SUPA = env.SUPABASE_URL, KEY = env.SUPABASE_SERVICE_ROLE_KEY;
const SB = { apikey: KEY, Authorization: `Bearer ${KEY}`, "content-type": "application/json" };
const SYSTEM = readFileSync(resolve(`${DIR}/system-prompt.txt`), "utf8");
const adc = () => JSON.parse(readFileSync(resolve(process.env.APPDATA || "", "gcloud/application_default_credentials.json"), "utf8"));
let vtok = null, vexp = 0;
async function vtoken() { if (vtok && Date.now() < vexp - 60000) return vtok; const a = adc(); const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: a.client_id, client_secret: a.client_secret, refresh_token: a.refresh_token, grant_type: "refresh_token" }) }); const j = await r.json(); vtok = j.access_token; vexp = Date.now() + (j.expires_in || 3599) * 1000; return vtok; }

function log(s) { console.log(s); appendFileSync(PROGRESS, s + "\n"); }

async function vertexCall(model, system, user, maxOut, thinkingBudget) {
  const gc = { temperature: model === STEM_MODEL ? 0.85 : 0, maxOutputTokens: maxOut, responseMimeType: "application/json" };
  if (thinkingBudget !== undefined) gc.thinkingConfig = { thinkingBudget };
  const body = { systemInstruction: { parts: [{ text: system }] }, contents: [{ role: "user", parts: [{ text: user }] }], generationConfig: gc };
  for (let a = 0; a < 5; a++) {
    try {
      const res = await fetch(`https://aiplatform.googleapis.com/v1/projects/bujhchi/locations/global/publishers/google/models/${model}:generateContent`, { method: "POST", headers: { "content-type": "application/json", Authorization: `Bearer ${await vtoken()}` }, body: JSON.stringify(body) });
      const t = await res.text();
      if (res.status === 429 || res.status >= 500) throw new Error(`retryable ${res.status}`);
      if (!res.ok) throw new Error(`vertex ${res.status}: ${t.slice(0, 120)}`);
      const j = JSON.parse(t); const u = j.usageMetadata || {};
      const inTok = u.promptTokenCount || 0, outTok = (u.candidatesTokenCount || 0) + (u.thoughtsTokenCount || 0);
      spent += (inTok / 1e6) * PRICE[model].i + (outTok / 1e6) * PRICE[model].o;
      if (model === GATE_MODEL) gateTok += inTok + outTok; else genTok += inTok + outTok;
      const out = (j.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? "").join("").trim();
      return JSON.parse(out);
    } catch (e) { if (a === 4) throw e; await new Promise((r) => setTimeout(r, 1200 * 2 ** a)); }
  }
}

function buildUser(s, correction) { return `BOARD/SUBJECT: ${s.board} ${s.subject}\nTOPIC: ${s.topic_name}\nTOTAL MARKS (new question must total exactly this): ${s.max_marks}\nORIGINAL HAS DIAGRAM: ${s.has_diagram}\n\nORIGINAL QUESTION:\n${(s.question_text || "").slice(0, MAX_CHARS)}\n\nORIGINAL MARK SCHEME:\n${(s.mark_scheme_text || "").slice(0, MAX_CHARS)}${correction ? `\n\nYOUR PREVIOUS ATTEMPT WAS REJECTED. FIX EXACTLY THESE PROBLEMS: ${correction}` : ""}`; }

async function genItem(s, correction) { const it = await vertexCall(STEM_MODEL, SYSTEM, buildUser(s, correction), 8000); it.subject = s.subject; it.topic = s.topic_name; it.max_marks = s.max_marks; it._src = s; return it; }

function harness(items) {
  writeFileSync(resolve(`${DIR}/_all_raw.json`), JSON.stringify({ items }, null, 2));
  const r = spawnSync("py", [resolve(`${DIR}/harness.py`), resolve(`${DIR}/_all_raw.json`), resolve(`${DIR}/_all_final.json`)], { encoding: "utf8" });
  if (r.status !== 0) throw new Error("harness failed: " + (r.stderr || "").slice(0, 200));
  return JSON.parse(readFileSync(resolve(`${DIR}/_all_final.json`), "utf8")).results;
}

const GATE_SYS = readFileSync(resolve(`${DIR}/verify.mjs`), "utf8").match(/const SYSTEM = `([\s\S]*?)`;/)[1];
const GATE_SCHEMA = { type: "object", properties: { verdict: { type: "string", enum: ["pass", "fix", "fail"] }, reason: { type: "string" } }, required: ["verdict", "reason"] };
async function gateOne(it) {
  const user = `SUBJECT: ${it.subject}\nMARKS: ${it.max_marks}\n\nQUESTION:\n${it.question_text}\n\nMARK SCHEME:\n${it.mark_scheme_text}`;
  // tiered gate: solver-verified computational items (their answer is already
  // guaranteed exact) get the cheap Flash gate for quality/ambiguity only;
  // descriptive/conceptual items (no solver values) get Pro for concept risk.
  const computational = it.computed_vals && Object.keys(it.computed_vals).length > 0;
  const model = computational ? "gemini-2.5-flash" : GATE_MODEL;
  try { return await vertexCall(model, GATE_SYS, user, 1200, computational ? 0 : 256); } catch { return { verdict: "error", reason: "gate error" }; }
}

async function pool(arr, n, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, arr.length) }, async () => {
    while (i < arr.length) { const idx = i++; await fn(arr[idx], idx); }
  }));
}

// process a chunk of sources (each carries ._task = {s, t}) with CONC-way
// parallel generation + gating + regeneration, batched harness in between.
async function processChunk(sources) {
  const items = new Array(sources.length);
  await pool(sources, CONC, async (s, idx) => {
    try { const it = await genItem(s); it._src = s; items[idx] = it; }
    catch (e) { items[idx] = { subject: s.subject, _src: s, error: String(e).slice(0, 60) }; }
  });
  let results = harness(items);
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const toGate = results.filter((r) => r.status === "ready" && r.gate?.verdict !== "pass");
    await pool(toGate, CONC, async (r) => { r.gate = await gateOne(r); r.production_ready = r.gate.verdict === "pass"; });
    const redo = results.map((r, i) => ({ r, i })).filter(({ r }) => r.status === "rejected" || (r.status === "ready" && r.gate && r.gate.verdict !== "pass"));
    if (!redo.length || attempt === MAX_ATTEMPTS) break;
    await pool(redo, CONC, async ({ r, i }) => {
      const s = items[i]._src; if (!s) return;
      const reason = r.status === "rejected" ? (r.validation.problems || []).join("; ") : `An examiner rejected it: ${r.gate.reason}`;
      try { const ni = await genItem(s, reason); ni._src = s; items[i] = ni; } catch (e) { items[i].error = String(e).slice(0, 60); }
    });
    results = harness(items);
  }
  results.forEach((r, i) => { r._src = items[i]._src; });
  return results;
}

async function insert(rows) {
  if (!rows.length) return;
  const res = await fetch(`${SUPA}/rest/v1/question_bank_questions`, { method: "POST", headers: { ...SB, Prefer: "return=minimal" }, body: JSON.stringify(rows) });
  if (!res.ok) throw new Error(`insert ${res.status}: ${(await res.text()).slice(0, 200)}`);
}

async function alreadyDone(topicId) {
  const r = await fetch(`${SUPA}/rest/v1/question_bank_questions?select=source_key&status=eq.generated&topic_id=eq.${topicId}`, { headers: SB });
  return new Set((await r.json()).map((x) => x.source_key));
}

// ---------- allocation ----------
async function allocate() {
  const r = await fetch(`${SUPA}/rest/v1/rpc/question_bank_subjects`, { method: "POST", headers: SB, body: "{}" });
  void r; // not used; we query topics directly
  const res = await fetch(`${SUPA}/rest/v1/question_bank_topics?select=id,board,subject,topic_name&status=eq.active`, { headers: SB });
  const topics = await res.json();
  // count active sources per topic
  const out = [];
  for (const t of topics) {
    const c = await fetch(`${SUPA}/rest/v1/question_bank_questions?select=id&status=eq.active&topic_id=eq.${t.id}`, { headers: { ...SB, Prefer: "count=exact", Range: "0-0" } });
    const n = Number((c.headers.get("content-range") || "0/0").split("/")[1]) || 0;
    if (n > 0) out.push({ ...t, sources: n });
  }
  const total = out.reduce((a, b) => a + b.sources, 0);
  for (const t of out) t.alloc = Math.max(FLOOR, Math.min(CAPPER, Math.round(TARGET * t.sources / total)));
  out.sort((a, b) => b.sources - a.sources);
  return out;
}

function buildRows(results) {
  const rows = [];
  for (const r of results) {
    const s = r._src; if (!s) continue;
    const t = s._t;
    const isLib = r.status === "pending_library_image";
    if (r.status !== "ready" && !isLib) continue;
    if (!isLib && !r.production_ready) continue;
    if (isLib) { if (libCount >= LIB_IMAGE_CAP) continue; libCount++; }
    rows.push({
      topic_id: t.id, board: t.board, subject: t.subject,
      question_text: r.question_text, mark_scheme_text: r.mark_scheme_text || "",
      max_marks: r.max_marks, has_diagram: r.has_diagram || false,
      status: "generated", source_key: `generated/${s.id}`,
      source_meta: { origin: "generated", source_id: s.id, skill: r.skill, board: t.board, gate: r.gate?.verdict || "n/a", svg: r.svg || null, needs_library_image: isLib, image_brief: r.image_brief || null, computed_vals: r.computed_vals || {} },
    });
  }
  return rows;
}

// fetch up-to `n` unused sources for a topic (each tagged with its topic ._t)
async function topicSources(t, n, done) {
  const sres = await fetch(`${SUPA}/rest/v1/question_bank_questions?select=id,board,subject,topic_id,max_marks,has_diagram,question_text,mark_scheme_text&status=eq.active&topic_id=eq.${t.id}&order=id&limit=${Math.min(n * 2 + 10, 150)}`, { headers: SB });
  const rows = (await sres.json()).filter((s) => !done.has(`generated/${s.id}`)).slice(0, n);
  rows.forEach((s) => { s.topic_name = t.topic_name; s._t = t; });
  return rows;
}

// ---------- run: breadth-first task list, processed in CONC-parallel chunks ----------
log(`\n=== RUN-ALL ${new Date().toISOString()} | target ${TARGET}, budget $${BUDGET_USD}, gen ${STEM_MODEL}, conc ${CONC} ===`);
const alloc = await allocate();
log(`Topics: ${alloc.length}, planned total: ${alloc.reduce((a, b) => a + b.alloc, 0)}`);

// build a flat, floor-first task list (pass1 floor for every topic, then depth)
const doneByTopic = new Map();
for (const t of alloc) doneByTopic.set(t.id, await alreadyDone(t.id));
const tasks = [];
for (const t of alloc) { const have = doneByTopic.get(t.id).size; const want = Math.max(0, Math.min(FLOOR, t.alloc) - have); if (want) tasks.push(...await topicSources(t, want, doneByTopic.get(t.id))); }
const floorTaskIds = new Set(tasks.map((s) => s.id));
for (const t of alloc) { const have = doneByTopic.get(t.id).size; const want = Math.max(0, t.alloc - Math.max(have, Math.min(FLOOR, t.alloc))); if (want) { const more = await topicSources(t, want + FLOOR, doneByTopic.get(t.id)); tasks.push(...more.filter((s) => !floorTaskIds.has(s.id)).slice(0, want)); } }
log(`Task list: ${tasks.length} sources to generate (floor-first).`);

for (let c = 0; c < tasks.length && spent < BUDGET_USD; c += CHUNK) {
  const results = await processChunk(tasks.slice(c, c + CHUNK));
  const rows = buildRows(results);
  try { await insert(rows); made += rows.length; } catch (e) { log(`  insert err: ${String(e).slice(0, 120)}`); }
  log(`chunk ${c / CHUNK + 1}/${Math.ceil(tasks.length / CHUNK)}: +${rows.length} (made ${made}, $${spent.toFixed(2)}, lib ${libCount})`);
}

if (spent >= BUDGET_USD) log(`BUDGET REACHED ($${spent.toFixed(2)}).`);
log(`\n=== DONE: made ${made} questions, lib-image ${libCount}, spent $${spent.toFixed(2)} (gen ${(genTok / 1e6).toFixed(2)}M tok, gate ${(gateTok / 1e6).toFixed(2)}M tok) ===`);
