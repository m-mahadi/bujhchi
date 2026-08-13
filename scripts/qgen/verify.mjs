// Independent verification gate. Takes harness output (ready items) and asks a
// STRONG, INDEPENDENT model (different family from the generator, to avoid
// correlated blind spots) to solve each question and judge whether the mark
// scheme is correct and the question is clean. Only verdict=pass items are
// production-ready. Numbers are already solver-exact, so the gate focuses on
// METHOD/concept correctness, ambiguity, and quality.
//
// Provider: GATE_PROVIDER=vertex (default, Gemini 2.5-pro) | deepseek (R1) |
// openai-compatible. For production use a different family than the generator.
// Usage: node scripts/qgen/verify.mjs <final.json> <out.json>
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const GATE_PROVIDER = process.env.GATE_PROVIDER || "vertex";
const GATE_MODEL = process.env.GATE_MODEL || (GATE_PROVIDER === "deepseek" ? "deepseek-reasoner" : "gemini-2.5-pro");
const CONCURRENCY = Number(process.env.GATE_CONCURRENCY) || 4;

function parseEnv(p) { const o = {}; for (const l of readFileSync(p, "utf8").split(/\r?\n/)) { const m = l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/); if (m) o[m[1]] = m[2].replace(/^["']|["']$/g, ""); } return o; }
const env = parseEnv(resolve("apps/worker/.env"));
const adc = () => JSON.parse(readFileSync(resolve(process.env.APPDATA || "", "gcloud/application_default_credentials.json"), "utf8"));
let vtok = null, vexp = 0;
async function vertexToken() {
  if (vtok && Date.now() < vexp - 60000) return vtok;
  const a = adc();
  const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: a.client_id, client_secret: a.client_secret, refresh_token: a.refresh_token, grant_type: "refresh_token" }) });
  const j = await r.json(); vtok = j.access_token; vexp = Date.now() + (j.expires_in || 3599) * 1000; return vtok;
}

const SYSTEM = `You are a STRICT senior O/A-Level examiner (Cambridge & Edexcel). You are given ONE exam question and its mark scheme. The numeric answers were computed by a verified solver, so do NOT re-check arithmetic; instead judge:
1. METHOD/CONCEPT: is the science/maths method correct, and is the mark-scheme answer the right answer to the question AS WRITTEN? Flag any wrong concept, wrong formula, or answer that doesn't match the question.
2. UNAMBIGUITY: is the question fully specified, answerable, and unambiguous (no missing data, no undefined terms, diagram referenced only if provided)?
3. MARK SCHEME: are the marking points sound and not over-accepting wrong answers? Is the command-word/marks match sensible?
4. QUALITY: syllabus-appropriate, clean wording, exam-realistic.
Return STRICT JSON: {"verdict":"pass"|"fix"|"fail","reason":"<= 20 words"}.
- pass: usable as-is in a real paper.
- fix: minor issue (wording/notation/over-acceptance) — salvageable.
- fail: wrong concept/answer, ambiguous, unanswerable, or otherwise unusable.
Be critical; when a question could mislead or mismark a student, choose fail.`;

const SCHEMA = { type: "object", properties: { verdict: { type: "string", enum: ["pass", "fix", "fail"] }, reason: { type: "string" } }, required: ["verdict", "reason"] };

async function gate(item) {
  const user = `SUBJECT: ${item.subject}\nMARKS: ${item.max_marks}\n\nQUESTION:\n${item.question_text}\n\nMARK SCHEME:\n${item.mark_scheme_text}${item.needs_library_image ? "\n\n(NOTE: this question needs a diagram that is not yet attached.)" : ""}`;
  let lastErr;
  for (let a = 0; a < 5; a++) {
    try {
      if (GATE_PROVIDER === "deepseek") {
        const res = await fetch("https://api.deepseek.com/chat/completions", { method: "POST", headers: { "content-type": "application/json", Authorization: `Bearer ${env.DEEPSEEK_API_KEY || process.env.DEEPSEEK_API_KEY}` }, body: JSON.stringify({ model: GATE_MODEL, temperature: 0, response_format: { type: "json_object" }, messages: [{ role: "system", content: SYSTEM }, { role: "user", content: user }] }) });
        const t = await res.text();
        if (res.status === 429 || res.status >= 500) throw new Error(`retryable ${res.status}`);
        if (!res.ok) throw new Error(`deepseek ${res.status}`);
        return JSON.parse(JSON.parse(t).choices[0].message.content);
      }
      const body = { systemInstruction: { parts: [{ text: SYSTEM }] }, contents: [{ role: "user", parts: [{ text: user }] }], generationConfig: { temperature: 0, maxOutputTokens: 4000, responseMimeType: "application/json", responseSchema: SCHEMA } };
      const res = await fetch(`https://aiplatform.googleapis.com/v1/projects/bujhchi/locations/global/publishers/google/models/${GATE_MODEL}:generateContent`, { method: "POST", headers: { "content-type": "application/json", Authorization: `Bearer ${await vertexToken()}` }, body: JSON.stringify(body) });
      const t = await res.text();
      if (res.status === 429 || res.status >= 500) throw new Error(`retryable ${res.status}`);
      if (!res.ok) throw new Error(`vertex ${res.status}`);
      const out = (JSON.parse(t).candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? "").join("").trim();
      return JSON.parse(out);
    } catch (e) { lastErr = e; await new Promise((r) => setTimeout(r, 1000 * 2 ** a)); }
  }
  return { verdict: "error", reason: String(lastErr).slice(0, 60) };
}

const [inp, outp] = [process.argv[2], process.argv[3]];
const data = JSON.parse(readFileSync(resolve(inp), "utf8"));
// only gate ready items that haven't already passed (avoids re-paying for
// items confirmed good in an earlier attempt)
const items = data.results.filter((r) => r.status === "ready" && r.gate?.verdict !== "pass");
console.log(`Gate (${GATE_PROVIDER}/${GATE_MODEL}): verifying ${items.length} ready items...`);
let i = 0;
await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
  while (i < items.length) { const it = items[i++]; const v = await gate(it); it.gate = v; it.production_ready = it.production_ready && v.verdict === "pass"; }
}));
const spread = {};
for (const it of items) spread[it.gate.verdict] = (spread[it.gate.verdict] || 0) + 1;
writeFileSync(resolve(outp), JSON.stringify(data, null, 2));
console.log("gate verdicts:", spread);
console.log(`PRODUCTION-READY (ready + gate pass): ${data.results.filter((r) => r.production_ready).length}`);
for (const it of items) if (it.gate.verdict !== "pass") console.log(`  ${it.gate.verdict.toUpperCase()} ${it.subject} ${it.max_marks}m: ${it.gate.reason}`);
