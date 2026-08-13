// Stage 1 of question generation: the model writes a fresh scenario + Python
// solution_code + mark-scheme/question TEMPLATES (with {placeholders}) + a
// structured diagram spec. It does NOT do arithmetic or draw freehand SVG --
// harness.py executes the code and renders the diagram deterministically.
//
// Provider-abstracted: PROVIDER=vertex (Gemini, default, for testing now),
// PROVIDER=deepseek (set DEEPSEEK_API_KEY), or PROVIDER=bedrock (Kimi K2.5 via
// AWS creds in apps/worker/.env; BEDROCK_QGEN_MODEL overrides the model).
// Bedrock generation + the existing Gemini verify gate = cross-family
// independence, which is the design the gate always wanted.
//
// Usage: node scripts/qgen/generate.mjs [--limit N]   -> writes raw items file
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const PROVIDER = process.env.PROVIDER || "vertex";
const RAW_OUT = resolve(process.env.RAW_OUT || "scripts/qgen/raw-items.json");
const LIMIT = process.argv.includes("--limit") ? Number(process.argv[process.argv.indexOf("--limit") + 1]) : 8;
const MAX_CHARS = 3200;
const ENGLISH = new Set(["English Language", "English Language B", "English Literature"]);

function parseEnv(p) { const o = {}; for (const l of readFileSync(p, "utf8").split(/\r?\n/)) { const m = l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/); if (m) o[m[1]] = m[2].replace(/^["']|["']$/g, ""); } return o; }
const env = parseEnv(resolve("apps/worker/.env"));
const SUPA = env.SUPABASE_URL, KEY = env.SUPABASE_SERVICE_ROLE_KEY;
const SB = { apikey: KEY, Authorization: `Bearer ${KEY}` };

// ---- providers ----
const adc = () => JSON.parse(readFileSync(resolve(process.env.APPDATA || "", "gcloud/application_default_credentials.json"), "utf8"));
let vtok = null, vexp = 0;
async function vertexToken() {
  if (vtok && Date.now() < vexp - 60000) return vtok;
  const a = adc();
  const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: a.client_id, client_secret: a.client_secret, refresh_token: a.refresh_token, grant_type: "refresh_token" }) });
  const j = await r.json(); vtok = j.access_token; vexp = Date.now() + (j.expires_in || 3599) * 1000; return vtok;
}

// Bedrock SDK is a dependency of packages/grading; resolve it from there so
// this script needs no root dependency of its own.
let bedrockClient = null;
let ConverseCommandCtor = null;
function bedrock() {
  if (!bedrockClient) {
    const req = createRequire(resolve("packages/grading/package.json"));
    const sdk = req("@aws-sdk/client-bedrock-runtime");
    ConverseCommandCtor = sdk.ConverseCommand;
    bedrockClient = new sdk.BedrockRuntimeClient({
      region: env.AWS_REGION || process.env.AWS_REGION || "us-west-2",
      credentials: {
        accessKeyId: env.AWS_ACCESS_KEY_ID || process.env.AWS_ACCESS_KEY_ID,
        secretAccessKey: env.AWS_SECRET_ACCESS_KEY || process.env.AWS_SECRET_ACCESS_KEY,
      },
    });
  }
  return bedrockClient;
}

// Kimi has no JSON response mode on Converse; strip a ```json fence if present.
function parseJsonLoose(text) {
  const t = text.trim();
  const fenced = t.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/);
  return JSON.parse(fenced ? fenced[1] : t);
}

async function callModel(system, user, isEnglish) {
  if (PROVIDER === "bedrock") {
    const model = process.env.BEDROCK_QGEN_MODEL || env.BEDROCK_QGEN_MODEL || "moonshotai.kimi-k2.5";
    const res = await bedrock().send(new ConverseCommandCtor({
      modelId: model,
      system: [{ text: system + "\n\nRespond with a single JSON object only — no prose, no markdown fences." }],
      messages: [{ role: "user", content: [{ text: user }] }],
      inferenceConfig: { temperature: 0.8, maxTokens: 16000 },
    }));
    const text = (res.output?.message?.content ?? []).map((b) => b.text ?? "").join("").trim();
    if (!text) throw new Error(`bedrock ${model}: empty response (${res.stopReason || "?"})`);
    return parseJsonLoose(text);
  }
  if (PROVIDER === "deepseek") {
    const res = await fetch("https://api.deepseek.com/chat/completions", {
      method: "POST",
      headers: { "content-type": "application/json", Authorization: `Bearer ${env.DEEPSEEK_API_KEY || process.env.DEEPSEEK_API_KEY}` },
      body: JSON.stringify({ model: process.env.DEEPSEEK_MODEL || "deepseek-chat", temperature: 0.8, response_format: { type: "json_object" }, messages: [{ role: "system", content: system }, { role: "user", content: user }] }),
    });
    const t = await res.text();
    if (!res.ok) throw new Error(`deepseek ${res.status}: ${t.slice(0, 200)}`);
    return JSON.parse(JSON.parse(t).choices[0].message.content);
  }
  // vertex (Gemini)
  const model = isEnglish ? "gemini-3.5-flash" : "gemini-2.5-pro";
  const body = { systemInstruction: { parts: [{ text: system }] }, contents: [{ role: "user", parts: [{ text: user }] }], generationConfig: { temperature: 0.85, maxOutputTokens: 22000, responseMimeType: "application/json" } };
  const url = `https://aiplatform.googleapis.com/v1/projects/bujhchi/locations/global/publishers/google/models/${model}:generateContent`;
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json", Authorization: `Bearer ${await vertexToken()}` }, body: JSON.stringify(body) });
  const t = await res.text();
  if (!res.ok) throw new Error(`vertex ${res.status}: ${t.slice(0, 200)}`);
  const out = (JSON.parse(t).candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? "").join("").trim();
  return JSON.parse(out);
}

const SYSTEM = readFileSync(resolve("scripts/qgen/system-prompt.txt"), "utf8");

async function fetchSources(n) {
  // diverse: spread across subjects + diagram flag
  const probes = [
    ["Physics", true], ["Physics", false], ["Chemistry", false], ["Chemistry", true],
    ["Biology", false], ["Mathematics", false], ["Mathematics", true],
    ["Further Mathematics", false], ["Further Pure Mathematics", false], ["English Language B", false],
  ];
  const sel = "id,board,subject,topic_id,max_marks,has_diagram,question_text,mark_scheme_text";
  const rows = [];
  for (const [sub, dia] of probes) {
    if (rows.length >= n) break;
    const q = `${SUPA}/rest/v1/question_bank_questions?select=${sel}&status=eq.active&subject=eq.${encodeURIComponent(sub)}&has_diagram=is.${dia}&limit=1`;
    const r = await fetch(q, { headers: SB });
    const row = (await r.json())[0];
    if (!row) continue;
    const tr = await fetch(`${SUPA}/rest/v1/question_bank_topics?select=topic_name&id=eq.${row.topic_id}`, { headers: SB });
    row.topic_name = (await tr.json())[0]?.topic_name || "";
    rows.push(row);
  }
  return rows.slice(0, n);
}

console.log(`Provider: ${PROVIDER}. Fetching ${LIMIT} sources...`);
const sources = await fetchSources(LIMIT);
const items = [];
for (const s of sources) {
  const user = `BOARD/SUBJECT: ${s.board} ${s.subject}\nTOPIC: ${s.topic_name}\nTOTAL MARKS (new question must total exactly this): ${s.max_marks}\nORIGINAL HAS DIAGRAM: ${s.has_diagram}\n\nORIGINAL QUESTION:\n${(s.question_text || "").slice(0, MAX_CHARS)}\n\nORIGINAL MARK SCHEME:\n${(s.mark_scheme_text || "").slice(0, MAX_CHARS)}`;
  process.stdout.write(`  - ${s.subject} (${s.has_diagram ? "diagram" : "text"}, ${s.max_marks}m)... `);
  try {
    const it = await callModel(SYSTEM, user, ENGLISH.has(s.subject));
    it._src = { id: s.id, subject: s.subject, max_marks: s.max_marks, has_diagram: s.has_diagram, question_text: s.question_text, mark_scheme_text: s.mark_scheme_text };
    it.subject = s.subject; it.topic = s.topic_name; it.max_marks = s.max_marks;
    items.push(it);
    console.log(`ok (${it.diagram ? it.diagram.type : it.needs_library_image ? "lib-image" : "text"})`);
  } catch (e) { console.log(`ERR ${String(e).slice(0, 90)}`); items.push({ subject: s.subject, error: String(e).slice(0, 120), _src: { id: s.id } }); }
}
writeFileSync(RAW_OUT, JSON.stringify({ items }, null, 2));
console.log(`\nWrote ${items.length} raw items to ${RAW_OUT}`);
