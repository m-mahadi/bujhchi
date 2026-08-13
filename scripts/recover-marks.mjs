// Recover the `marks_unknown` bucket: those questions have a full mark scheme
// but the earlier regex pass couldn't parse a total. Use Vertex flash-lite to
// (1) determine total marks and (2) verify Q<->MS correspondence in one call,
// then reactivate rows that have BOTH a confident mark total AND a matching MS.
// Usage: node scripts/recover-marks.mjs [--apply]
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const PROJECT = "bujhchi", LOCATION = "global", HOST = "aiplatform.googleapis.com";
const MODEL = "gemini-2.5-flash-lite", CONCURRENCY = 6, MAX_CHARS = 2800;
const OUT_FILE = resolve("scripts/marks-recovery.json");
const APPLY = process.argv.includes("--apply");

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
const SB = { apikey: KEY, Authorization: `Bearer ${KEY}`, "content-type": "application/json" };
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

const SYSTEM = `You are given an exam QUESTION and its MARK SCHEME.

TASK 1 — TOTAL MARKS: the total marks for the WHOLE question (all sub-parts summed).
Prefer an explicit total ("[Total: 12]", "Total for Question 3 = 12 marks"). Otherwise sum the
per-part marks shown as (2)(3)(1)->6 or [1][2]->3, or count the B1/M1/A1 marking points.
If you cannot determine it confidently, return null. Valid totals are 1..40.

TASK 2 — CORRESPONDENCE (not correctness): does the mark scheme belong to THIS question?
Judge by same topic/scenario/structure. Do NOT verify the maths — worked/simplified/integrated
forms that look different are NORMAL and still a match. "mismatch" only for a clearly different
question/topic; "not_markscheme" for grade boundaries/instructions/front-matter; "garbled" for
unreadable. A question may reference a diagram not shown — never penalise that.

Return STRICT JSON: {"total_marks": integer or null, "verdict": "match"|"mismatch"|"not_markscheme"|"garbled", "reason": "<=10 words"}.`;
const SCHEMA = {
  type: "object",
  properties: {
    total_marks: { type: "integer", nullable: true },
    verdict: { type: "string", enum: ["match", "mismatch", "not_markscheme", "garbled"] },
    reason: { type: "string" },
  },
  required: ["verdict", "reason"],
};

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
  return { total_marks: null, verdict: "error", reason: String(lastErr).slice(0, 50) };
}

async function fetchBucket() {
  const rows = [];
  for (let off = 0; ; off += 1000) {
    const url = `${URL}/rest/v1/question_bank_questions?select=id,question_text,mark_scheme_text,has_diagram,source_meta&status=eq.disabled&source_meta->>disabled_reason=eq.marks_unknown&order=id&limit=1000&offset=${off}`;
    const res = await fetch(url, { headers: SB });
    const page = await res.json(); rows.push(...page); if (page.length < 1000) break;
  }
  return rows.filter((r) => (r.mark_scheme_text || "").trim().length >= 40);
}

async function patchGroup(ids, bodyObj) {
  for (let i = 0; i < ids.length; i += 100) {
    const chunk = ids.slice(i, i + 100);
    const res = await fetch(`${URL}/rest/v1/question_bank_questions?id=in.(${chunk.join(",")})`, {
      method: "PATCH", headers: { ...SB, Prefer: "return=minimal" }, body: JSON.stringify(bodyObj),
    });
    if (!res.ok) throw new Error(`PATCH ${res.status}: ${(await res.text()).slice(0, 150)}`);
  }
}

console.log("Fetching marks_unknown bucket...");
const rows = await fetchBucket();
console.log(`Candidates with MS text: ${rows.length}`);
const verdicts = new Map();
let i = 0, done = 0;
await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
  while (i < rows.length) {
    const row = rows[i++];
    verdicts.set(row.id, await classify(row));
    done++;
    if (done % 150 === 0) process.stdout.write(`  ...${done}/${rows.length}\n`);
  }
}));

const results = rows.map((r) => {
  const v = verdicts.get(r.id);
  const marks = Number.isInteger(v.total_marks) ? v.total_marks : null;
  const recoverable = v.verdict === "match" && marks !== null && marks >= 1 && marks <= 40;
  return { id: r.id, label: r.source_meta?.question_label, subject: r.source_meta?.subject, marks, verdict: v.verdict, reason: v.reason, recoverable };
});
writeFileSync(OUT_FILE, JSON.stringify({ generatedAt: new Date().toISOString(), results }, null, 2));

const recoverable = results.filter((r) => r.recoverable);
const spread = {};
for (const r of results) spread[r.verdict] = (spread[r.verdict] || 0) + 1;
const noMarks = results.filter((r) => r.verdict === "match" && r.marks === null).length;
console.log("\n=== MARKS RECOVERY ===");
console.log("verdict spread:", spread);
console.log(`match but no determinable marks: ${noMarks}`);
console.log(`RECOVERABLE (match + valid marks): ${recoverable.length}`);

if (!APPLY) { console.log("\nDRY RUN — re-run with --apply to reactivate."); process.exit(0); }

console.log("\nReactivating (grouped by mark value)...");
const byMarks = new Map();
for (const r of recoverable) { if (!byMarks.has(r.marks)) byMarks.set(r.marks, []); byMarks.get(r.marks).push(r.id); }
for (const [marks, ids] of byMarks) {
  await patchGroup(ids, { status: "active", max_marks: marks, updated_at: new Date().toISOString() });
  process.stdout.write(`  marks=${marks}: ${ids.length} reactivated\n`);
}
console.log("DONE. Reactivated", recoverable.length);
