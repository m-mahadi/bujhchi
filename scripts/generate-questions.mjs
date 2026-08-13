// Generate ORIGINAL, parallel questions+mark-schemes derived from (not copied
// from) real past-paper rows, using Gemini 2.5 Pro. Each output tests the same
// skill/difficulty/mark-structure as its source but with a wholly new scenario,
// numbers and wording. Diagram questions emit self-contained SVG, or flag for a
// library image when a faithful illustration can't be drawn as SVG.
//
// SAMPLE mode (default): a small diverse set for review.
// Usage: node scripts/generate-questions.mjs            (sample, dry — writes file)
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const PROJECT = "bujhchi", LOCATION = "global", HOST = "aiplatform.googleapis.com";
const STEM_MODEL = "gemini-2.5-pro";
const ENGLISH_MODEL = "gemini-3.5-flash";
const MAX_CHARS = 3500;
const OUT_FILE = resolve(process.env.OUT_FILE || "scripts/generated-samples.json");
const ENGLISH_SUBJECTS = new Set(["English Language", "English Language B", "English Literature"]);

function parseEnv(p) {
  const o = {};
  for (const l of readFileSync(p, "utf8").split(/\r?\n/)) {
    const m = l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) o[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  return o;
}
const env = parseEnv(resolve("apps/worker/.env"));
const SUPA = env.SUPABASE_URL, KEY = env.SUPABASE_SERVICE_ROLE_KEY;
const SB = { apikey: KEY, Authorization: `Bearer ${KEY}` };
const adc = JSON.parse(readFileSync(resolve(process.env.APPDATA || "", "gcloud/application_default_credentials.json"), "utf8"));
let tok = null, exp = 0;
async function getToken() {
  if (tok && Date.now() < exp - 60000) return tok;
  const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: adc.client_id, client_secret: adc.client_secret, refresh_token: adc.refresh_token, grant_type: "refresh_token" }) });
  const j = await r.json(); tok = j.access_token; exp = Date.now() + (j.expires_in || 3599) * 1000; return tok;
}

const SYSTEM = `You are an expert O/A-Level exam author for the Cambridge (CAIE) and Edexcel international boards. You are given ONE original past-paper QUESTION and its MARK SCHEME. Write a BRAND-NEW, ORIGINAL question that is a faithful PARALLEL of it.

KEEP THE SAME (so it tests identically):
- syllabus skill / concept being assessed
- difficulty level
- number and lettering of sub-parts ((a)(b)(c) / (i)(ii)) and their command words ("State", "Calculate", "Explain", "Describe", "Show that"...)
- the TOTAL marks and the per-sub-part mark allocation

CHANGE EVERYTHING ELSE (so it is your own original expression, not a copy):
- the scenario, context, objects, names, substances, settings
- all numbers, quantities and data
- all wording and phrasing
NEVER reuse the original's sentences, scenario, specific values, or phrasing. Do not paraphrase the original — invent a fresh context that exercises the same skill.

HARD CORRECTNESS RULES (nothing hallucinated):
- Actually SOLVE your new question. The mark scheme must contain the CORRECT answers and correct worked marking points. Do the arithmetic/algebra/chemistry/physics correctly.
- The marks in the mark scheme MUST sum exactly to max_marks.
- Never state a fact, value, formula or reaction that is wrong. If unsure, choose a simpler scenario you can solve with certainty.

MARK SCHEME FORMAT (match real exam style):
- Break down per sub-part. Use marking codes: M1 (method), A1 (accuracy/answer), B1 (independent), with marks in brackets, plus oe (or equivalent), ecf (error carried forward), cao, ora where relevant. Match the granularity of the provided original mark scheme.

DIAGRAM (only if the original has one):
- If a graph, geometric figure, circuit, force/ray diagram or simple apparatus is needed: produce a SELF-CONTAINED, CORRECT SVG (include viewBox, ~360 wide, readable <text> labels, standard symbols, no external refs) that your question explicitly refers to and that is fully consistent with your question and mark scheme.
- If a faithful diagram needs a detailed biological/anatomical/realistic illustration that cannot be drawn correctly as clean SVG, DO NOT invent an inaccurate picture: set needs_library_image=true and write image_brief describing exactly what diagram is required.

Return STRICT JSON ONLY:
{"question_text": string, "mark_scheme_text": string, "max_marks": integer, "has_diagram": boolean, "svg": string|null, "needs_library_image": boolean, "image_brief": string|null, "skill": string, "self_check": string}
- question_text: markdown; if there is a diagram, reference it inline as [diagram].
- self_check: one line confirming you solved it and the marks sum to max_marks.`;

const SCHEMA = {
  type: "object",
  properties: {
    question_text: { type: "string" },
    mark_scheme_text: { type: "string" },
    max_marks: { type: "integer" },
    has_diagram: { type: "boolean" },
    svg: { type: "string", nullable: true },
    needs_library_image: { type: "boolean" },
    image_brief: { type: "string", nullable: true },
    skill: { type: "string" },
    self_check: { type: "string" },
  },
  required: ["question_text", "mark_scheme_text", "max_marks", "has_diagram", "skill", "self_check"],
};

async function generate(src, correction = "") {
  const model = ENGLISH_SUBJECTS.has(src.subject) ? ENGLISH_MODEL : STEM_MODEL;
  const user = `BOARD/SUBJECT: ${src.board} ${src.subject}\nTOPIC: ${src.topic_name}\nTOTAL MARKS (your new question MUST total exactly this): ${src.max_marks}\nHAS DIAGRAM: ${src.has_diagram}\n\nORIGINAL QUESTION:\n${(src.question_text || "").slice(0, MAX_CHARS)}\n\nORIGINAL MARK SCHEME:\n${(src.mark_scheme_text || "").slice(0, MAX_CHARS)}${correction ? `\n\nCORRECTION REQUIRED: ${correction}` : ""}`;
  const body = {
    systemInstruction: { parts: [{ text: SYSTEM }] },
    contents: [{ role: "user", parts: [{ text: user }] }],
    generationConfig: { temperature: 0.7, maxOutputTokens: 22000, responseMimeType: "application/json", responseSchema: SCHEMA },
  };
  const url = `https://${HOST}/v1/projects/${PROJECT}/locations/${LOCATION}/publishers/google/models/${model}:generateContent`;
  let lastErr;
  for (let a = 0; a < 5; a++) {
    try {
      const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json", Authorization: `Bearer ${await getToken()}` }, body: JSON.stringify(body) });
      const text = await res.text();
      if (res.status === 429 || res.status >= 500) throw new Error(`retryable ${res.status}`);
      if (!res.ok) throw new Error(`vertex ${res.status}: ${text.slice(0, 200)}`);
      const json = JSON.parse(text);
      const u = json.usageMetadata || {};
      const out = (json.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? "").join("").trim();
      const parsed = JSON.parse(out);
      return { ...parsed, _model: model, _in: u.promptTokenCount || 0, _out: (u.candidatesTokenCount || 0) + (u.thoughtsTokenCount || 0) };
    } catch (e) { lastErr = e; await new Promise((r) => setTimeout(r, 1200 * 2 ** a)); }
  }
  return { error: String(lastErr).slice(0, 120), _model: model };
}

// Curated diverse sample: span subjects + diagram types.
const PROBES = [
  { subject: "Physics", diagram: true, kw: "graph" },
  { subject: "Physics", diagram: true, kw: "circuit" },
  { subject: "Mathematics", diagram: true, kw: "triangle" },
  { subject: "Chemistry", diagram: false },
  { subject: "Biology", diagram: false },
  { subject: "Mathematics", diagram: false },
  { subject: "Further Mathematics", diagram: false },
  { subject: "English Language B", diagram: false },
];

async function fetchSource(p) {
  const sel = "id,board,subject,topic_id,max_marks,has_diagram,question_text,mark_scheme_text";
  let q = `${SUPA}/rest/v1/question_bank_questions?select=${sel}&status=eq.active&subject=eq.${encodeURIComponent(p.subject)}&has_diagram=is.${p.diagram}`;
  if (p.kw) q += `&question_text=ilike.*${p.kw}*`;
  q += "&limit=1";
  const res = await fetch(q, { headers: SB });
  const rows = await res.json();
  const row = rows[0];
  if (!row) return null;
  // topic name
  const tr = await fetch(`${SUPA}/rest/v1/question_bank_topics?select=topic_name&id=eq.${row.topic_id}`, { headers: SB });
  row.topic_name = (await tr.json())[0]?.topic_name || "";
  return row;
}

console.log("Fetching diverse sources...");
const sources = [];
for (const p of PROBES) { const s = await fetchSource(p); if (s) sources.push(s); }
console.log(`Sources: ${sources.length}. Generating with 2.5-pro / 3.5-flash...`);

const out = [];
let cost = 0;
for (const s of sources) {
  process.stdout.write(`  - ${s.subject} (${s.has_diagram ? "diagram" : "text"}, ${s.max_marks}m)... `);
  let g = await generate(s);
  // guard: total marks must equal the source; regenerate once if not
  if (!g.error && g.max_marks !== s.max_marks) {
    g = await generate(s, `Your previous attempt totalled ${g.max_marks} marks, but the total MUST be exactly ${s.max_marks}. Rewrite so the sub-part marks sum to exactly ${s.max_marks}.`);
  }
  // 2.5-pro: ~$1.25/M in, ~$10/M out; 3.5-flash ~$0.3/$2.5
  const pr = g._model === STEM_MODEL ? { i: 1.25, o: 10 } : { i: 0.3, o: 2.5 };
  cost += ((g._in || 0) / 1e6) * pr.i + ((g._out || 0) / 1e6) * pr.o;
  out.push({ source: { id: s.id, subject: s.subject, topic: s.topic_name, max_marks: s.max_marks, has_diagram: s.has_diagram, question_text: s.question_text, mark_scheme_text: s.mark_scheme_text }, generated: g });
  console.log(g.error ? `ERR ${g.error}` : `ok (${g.max_marks}m${g.has_diagram ? (g.svg ? ", svg" : g.needs_library_image ? ", needs-image" : "") : ""})`);
}
writeFileSync(OUT_FILE, JSON.stringify({ generatedAt: new Date().toISOString(), estCost: cost, samples: out }, null, 2));
console.log(`\nWrote ${out.length} samples to ${OUT_FILE}. est cost $${cost.toFixed(3)}`);
