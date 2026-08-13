// Re-scan the flagged rows with a CORRESPONDENCE-not-CORRECTNESS prompt. The
// first pass over-flagged math questions whose mark schemes show worked/
// integrated/factorised forms that look different from the question. This pass
// forbids verifying the maths and only keeps genuine topic/structure/number
// mismatches. Writes `final` + `finalBad` onto each flagged row.
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const PROJECT = "bujhchi", LOCATION = "global", HOST = "aiplatform.googleapis.com";
const MODEL = "gemini-2.5-flash-lite", CONCURRENCY = 6, MAX_CHARS = 2800;
const OUT_FILE = resolve("scripts/ms-alignment-verdicts.json");

function parseEnv(p) {
  const o = {};
  for (const l of readFileSync(p, "utf8").split(/\r?\n/)) {
    const m = l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) o[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  return o;
}
const env = parseEnv(resolve("apps/worker/.env"));
const SUPABASE_URL = env.SUPABASE_URL, SERVICE_KEY = env.SUPABASE_SERVICE_ROLE_KEY;
const adc = JSON.parse(readFileSync(resolve(process.env.APPDATA || "", "gcloud/application_default_credentials.json"), "utf8"));
let tok = null, exp = 0;
async function getToken() {
  if (tok && Date.now() < exp - 60000) return tok;
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: adc.client_id, client_secret: adc.client_secret, refresh_token: adc.refresh_token, grant_type: "refresh_token" }),
  });
  const j = await r.json(); tok = j.access_token; exp = Date.now() + (j.expires_in || 3599) * 1000; return tok;
}

const SYSTEM = `You decide whether an exam MARK SCHEME belongs to its QUESTION — i.e. it is the answer key for THAT question, not a different one.

Judge by CORRESPONDENCE, not correctness:
- Same topic / scenario / figure / context.
- The sub-part structure broadly lines up.
- It is an actual answer key (not grade boundaries, generic instructions, or front-matter).

CRITICAL: Do NOT verify mathematical or numeric correctness. Mark schemes routinely show worked, simplified, integrated, differentiated, factorised or rearranged forms that look different from the expressions in the question — this is NORMAL and still a MATCH. Never flag mismatch merely because an expression, derivative, integral, root, or number looks different from the question.

Only return a non-match when the mark scheme is clearly about a DIFFERENT topic/scenario, explicitly answers a DIFFERENT question number, or is not an answer key at all.
A question may reference a diagram/figure/table not shown to you — never penalise missing diagrams.

Return STRICT JSON: {"verdict": "match"|"mismatch"|"not_markscheme"|"garbled", "confidence":0..1, "reason":"<=12 words"}.
- match: corresponds to this question.
- mismatch: clearly a different question/topic.
- not_markscheme: grade boundaries / generic instructions / front-matter, not answers.
- garbled: unreadable / near-empty / structurally broken.
When unsure, prefer "match".`;
const SCHEMA = { type: "object", properties: { verdict: { type: "string", enum: ["match", "mismatch", "not_markscheme", "garbled"] }, confidence: { type: "number" }, reason: { type: "string" } }, required: ["verdict", "confidence", "reason"] };

async function classify(row) {
  const q = (row.question_text || "").slice(0, MAX_CHARS), ms = (row.mark_scheme_text || "").slice(0, MAX_CHARS);
  const label = row.source_meta?.question_label || "?";
  const body = {
    systemInstruction: { parts: [{ text: SYSTEM }] },
    contents: [{ role: "user", parts: [{ text: `QUESTION (label ${label}${row.has_diagram ? ", has diagram" : ""}):\n${q}\n\n---\nMARK SCHEME:\n${ms}` }] }],
    generationConfig: { temperature: 0, maxOutputTokens: 160, responseMimeType: "application/json", responseSchema: SCHEMA },
  };
  const url = `https://${HOST}/v1/projects/${PROJECT}/locations/${LOCATION}/publishers/google/models/${MODEL}:generateContent`;
  let lastErr;
  for (let a = 0; a < 7; a++) {
    try {
      const token = await getToken();
      const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify(body) });
      const text = await res.text();
      if (res.status === 429 || res.status >= 500) throw new Error(`retryable ${res.status}`);
      if (!res.ok) throw new Error(`vertex ${res.status}`);
      const out = (JSON.parse(text).candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? "").join("").trim();
      return JSON.parse(out);
    } catch (e) { lastErr = e; await new Promise((r) => setTimeout(r, 800 * 2 ** a + Math.random() * 500)); }
  }
  return { verdict: "error", confidence: 0, reason: String(lastErr).slice(0, 60) };
}

async function fetchAll() {
  const rows = [];
  for (let off = 0; ; off += 1000) {
    const url = `${SUPABASE_URL}/rest/v1/question_bank_questions?select=id,question_text,mark_scheme_text,has_diagram,status,source_meta&or=(status.eq.active,and(status.eq.disabled,source_meta->>disabled_reason.eq.ms_misaligned))&order=id&limit=1000&offset=${off}`;
    const res = await fetch(url, { headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` } });
    const page = await res.json(); rows.push(...page); if (page.length < 1000) break;
  }
  return rows;
}

const BAD = new Set(["mismatch", "not_markscheme", "garbled"]);
const data = JSON.parse(readFileSync(OUT_FILE, "utf8"));
const flaggedIds = new Set(data.results.filter((r) => r.stage1Bad).map((r) => r.id));
console.log(`Re-scanning ${flaggedIds.size} flagged rows with correspondence prompt...`);
const all = await fetchAll();
const todo = all.filter((r) => flaggedIds.has(r.id));
const byId = new Map(data.results.map((r) => [r.id, r]));

let i = 0, done = 0, rescued = 0, stillBad = 0;
await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
  while (i < todo.length) {
    const row = todo[i++];
    const v = await classify(row);
    const rec = byId.get(row.id);
    rec.final = v.verdict; rec.final_reason = v.reason; rec.finalBad = BAD.has(v.verdict);
    if (rec.finalBad) stillBad++; else rescued++;
    done++;
    if (done % 150 === 0) process.stdout.write(`  ...${done}/${todo.length} (rescued=${rescued} stillBad=${stillBad})\n`);
  }
}));

// rows that were never flagged keep finalBad=false
for (const r of data.results) if (r.finalBad === undefined) r.finalBad = false;
writeFileSync(OUT_FILE, JSON.stringify(data, null, 2));
const finalBad = data.results.filter((r) => r.finalBad);
const spread = {};
for (const r of finalBad) spread[r.final] = (spread[r.final] || 0) + 1;
console.log("\n=== RESCAN DONE ===");
console.log(`flagged before: ${todo.length}  rescued (now match): ${rescued}  still bad: ${stillBad}`);
console.log("final-bad verdict spread:", spread);
console.log(`FINAL to disable: ${finalBad.length} (${((finalBad.length / data.results.length) * 100).toFixed(1)}%)`);
