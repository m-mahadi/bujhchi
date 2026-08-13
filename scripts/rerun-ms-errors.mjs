// Re-run only the rows that errored (HTTP 429) in the main verification pass,
// at low concurrency to stay under flash-lite's rate limit. Merges fresh
// verdicts back into ms-alignment-verdicts.json.
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const PROJECT = "bujhchi";
const LOCATION = "global";
const HOST = "aiplatform.googleapis.com";
const MODEL = "gemini-2.5-flash-lite";
const CONCURRENCY = 6;
const MAX_CHARS = 2800;
const OUT_FILE = resolve("scripts/ms-alignment-verdicts.json");

function parseEnv(path) {
  const out = {};
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  return out;
}
const env = parseEnv(resolve("apps/worker/.env"));
const SUPABASE_URL = env.SUPABASE_URL;
const SERVICE_KEY = env.SUPABASE_SERVICE_ROLE_KEY;

const adc = JSON.parse(
  readFileSync(resolve(process.env.APPDATA || "", "gcloud/application_default_credentials.json"), "utf8"),
);
let tok = null;
let exp = 0;
async function getToken() {
  if (tok && Date.now() < exp - 60000) return tok;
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
  const j = await res.json();
  tok = j.access_token;
  exp = Date.now() + (j.expires_in || 3599) * 1000;
  return tok;
}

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
const SCHEMA = {
  type: "object",
  properties: {
    verdict: { type: "string", enum: ["match", "mismatch", "not_markscheme", "garbled"] },
    confidence: { type: "number" },
    reason: { type: "string" },
  },
  required: ["verdict", "confidence", "reason"],
};

async function classify(row) {
  const q = (row.question_text || "").slice(0, MAX_CHARS);
  const ms = (row.mark_scheme_text || "").slice(0, MAX_CHARS);
  const label = row.source_meta?.question_label || "?";
  const body = {
    systemInstruction: { parts: [{ text: SYSTEM }] },
    contents: [
      { role: "user", parts: [{ text: `QUESTION (label ${label}${row.has_diagram ? ", has diagram" : ""}):\n${q}\n\n---\nMARK SCHEME:\n${ms}` }] },
    ],
    generationConfig: { temperature: 0, maxOutputTokens: 160, responseMimeType: "application/json", responseSchema: SCHEMA },
  };
  const url = `https://${HOST}/v1/projects/${PROJECT}/locations/${LOCATION}/publishers/google/models/${MODEL}:generateContent`;
  let lastErr;
  for (let attempt = 0; attempt < 7; attempt += 1) {
    try {
      const token = await getToken();
      const res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
      });
      const text = await res.text();
      if (res.status === 429 || res.status >= 500) throw new Error(`retryable ${res.status}`);
      if (!res.ok) throw new Error(`vertex ${res.status}: ${text.slice(0, 200)}`);
      const out = (JSON.parse(text).candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? "").join("").trim();
      return JSON.parse(out);
    } catch (e) {
      lastErr = e;
      await new Promise((r) => setTimeout(r, 800 * 2 ** attempt + Math.random() * 500));
    }
  }
  return { verdict: "error", confidence: 0, reason: String(lastErr).slice(0, 80) };
}

async function fetchAll() {
  const rows = [];
  for (let offset = 0; ; offset += 1000) {
    const url =
      `${SUPABASE_URL}/rest/v1/question_bank_questions?select=id,question_text,mark_scheme_text,has_diagram,status,source_meta` +
      `&or=(status.eq.active,and(status.eq.disabled,source_meta->>disabled_reason.eq.ms_misaligned))&order=id&limit=1000&offset=${offset}`;
    const res = await fetch(url, { headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` } });
    const page = await res.json();
    rows.push(...page);
    if (page.length < 1000) break;
  }
  return rows;
}

const data = JSON.parse(readFileSync(OUT_FILE, "utf8"));
const errIds = new Set(data.results.filter((r) => r.s1 === "error").map((r) => r.id));
console.log(`Re-running ${errIds.size} errored rows at concurrency ${CONCURRENCY}...`);
const all = await fetchAll();
const todo = all.filter((r) => errIds.has(r.id));
const byId = new Map(data.results.map((r) => [r.id, r]));

const BAD = new Set(["mismatch", "not_markscheme", "garbled"]);
let i = 0;
let done = 0;
let stillErr = 0;
await Promise.all(
  Array.from({ length: CONCURRENCY }, async () => {
    while (i < todo.length) {
      const row = todo[i++];
      const v = await classify(row);
      const rec = byId.get(row.id);
      rec.s1 = v.verdict;
      rec.s1_reason = v.reason;
      rec.stage1Bad = BAD.has(v.verdict);
      rec.bothBad = rec.stage1Bad; // single-pass; recall policy uses stage1Bad
      if (v.verdict === "error") stillErr += 1;
      done += 1;
      if (done % 100 === 0) process.stdout.write(`  ...${done}/${todo.length} (stillErr=${stillErr})\n`);
    }
  }),
);

writeFileSync(OUT_FILE, JSON.stringify(data, null, 2));
const spread = {};
for (const r of data.results) spread[r.s1] = (spread[r.s1] || 0) + 1;
console.log("\n=== RERUN DONE ===");
console.log("re-ran:", todo.length, "still errored:", stillErr);
console.log("full verdict spread:", spread);
console.log("total stage1Bad:", data.results.filter((r) => r.stage1Bad).length);
