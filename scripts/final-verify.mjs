// FINAL authoritative Q<->MS pass with gemini-3.5-flash + explicit context
// caching (the long rubric is cached once, so every call only pays for the
// variable question+mark-scheme). Runs on active questions AND the
// flash-lite-flagged buckets, so the stronger model both verifies live
// questions and rescues earlier false positives.
// Usage: node scripts/final-verify.mjs [--test N] [--apply]
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const PROJECT = "bujhchi", LOCATION = "global", HOST = "aiplatform.googleapis.com";
const MODEL = process.env.MODEL || "gemini-3.5-flash";
const CONCURRENCY = Number(process.env.CONCURRENCY) || 8, MAX_CHARS = 3000;
const DISABLED_ONLY = !!process.env.DISABLED_ONLY;
const OUT_FILE = resolve(process.env.OUT_FILE || "scripts/final-verify-verdicts.json");
const TEST_N = process.argv.includes("--test") ? Number(process.argv[process.argv.indexOf("--test") + 1]) : 0;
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
  const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: adc.client_id, client_secret: adc.client_secret, refresh_token: adc.refresh_token, grant_type: "refresh_token" }) });
  const j = await r.json(); tok = j.access_token; exp = Date.now() + (j.expires_in || 3599) * 1000; return tok;
}

const SYSTEM = `You are a meticulous exam-content auditor. You receive ONE exam QUESTION and ONE MARK SCHEME and must decide whether that mark scheme is the official answer key for THIS specific question.

Your ONLY job is to judge CORRESPONDENCE, never correctness.

============================ WHAT IS A MATCH ============================
Return "match" when the mark scheme is the answer key / marking guidance for THIS question:
- Same topic, scenario, physical setup, named quantities, context, and sub-part labels ((a)(b)(c) / (i)(ii)(iii)).
- It reads like answers for this task: expected answers, acceptable alternatives, marking points (B1/M1/A1/AO1/ECF/oe/cao), or level descriptors written for THIS task.
It is STILL a match when:
- The mark scheme shows worked, simplified, integrated, differentiated, factorised, expanded, substituted or rearranged forms that look DIFFERENT from the expressions printed in the question. This is normal — the mark scheme shows the result of the work.
- The mark scheme covers sub-parts that the (possibly OCR-truncated) question text does not fully show.
- The question references a diagram, figure, graph, photo or table you cannot see. NEVER penalise missing visuals.
- The mark scheme is terse, abbreviated, or contains minor OCR noise, as long as it clearly belongs to this question.
- The mark scheme text for this question is followed by stray fragments of the NEXT question's scheme (segmentation bleed). If the FIRST part clearly answers this question, it is a match.

================== CRITICAL: DO NOT VERIFY THE MATHS/SCIENCE ==================
Never compute. Never check whether an answer is numerically or algebraically correct. Never return mismatch because an expression, derivative, integral, root, coefficient, ratio or number differs from what the question shows. Example: question "f'(x) = 6x - 8e^{2x}, find f(x)" with mark scheme "f(x) = 3x^2 - 4e^{2x} + c" is a MATCH — that is the integral. Judge ONLY whether both are about the SAME problem.

============================ WHAT IS NOT A MATCH ============================
- "mismatch": the mark scheme is clearly about a DIFFERENT question — different topic/scenario, OR it explicitly answers a different question number, OR its sub-parts are unrelated to this question.
- "not_markscheme": it is not an answer key at all — grade boundaries, generic marking principles/instructions, a contents/cover page, the question paper text repeated back, or a generic essay levels-grid with no link to THIS task.
- "garbled": unreadable, near-empty, or so broken by OCR it cannot serve as an answer key.

When GENUINELY unsure, choose "match" (favour keeping the question).

================================ OUTPUT ================================
Return STRICT JSON ONLY (no prose, no markdown):
{"verdict":"match"|"mismatch"|"not_markscheme"|"garbled","confidence":0.0-1.0,"reason":"<= 12 words"}

============================ WORKED EXAMPLES ============================
A) Q: "Sara invests $3000 for 2 years at 7.5% simple interest. Calculate the interest." MS: "9  450  M1 for 3000 x 7.5 x 2 / 100  A1" -> {"verdict":"match","confidence":0.97,"reason":"same simple-interest problem, 450 is worked answer"}
B) Q: "This question is about the halogens. Predict the state and colour of astatine." MS: "8(a) displayed formula of but-1-ene; but-2-ene; isomers..." -> {"verdict":"mismatch","confidence":0.96,"reason":"organic isomers, not halogens"}
C) Q: "Fig 8.1 shows a section through the heart. Name two vessels carrying oxygenated blood." MS: "I chloroplasts; energy for respiration..." -> {"verdict":"mismatch","confidence":0.95,"reason":"chloroplasts/respiration, not heart vessels"}
D) Q: "Differentiate y = (2x-5)/(x-1) - 12x and find stationary points." MS: "dy/dx = 2(x-1)... -12 ... ALT y = (-12x^2+14x-5)/(x-1)..." -> {"verdict":"match","confidence":0.95,"reason":"same curve, quotient-rule working"}
E) Q: "A curve passes through P(0,-3) with f'(x)=6x-8e^{2x}; find the curve." MS: "f(x)=3x^2-4e^{2x}+c; -3 = -4 + c so c = 1" -> {"verdict":"match","confidence":0.96,"reason":"integral of given derivative, same problem"}
F) Q: "Write an article for your school magazine about a survival experience." MS: "A suitable register for a school magazine should be adopted; candidates may mention... (survival points)" -> {"verdict":"match","confidence":0.9,"reason":"task-specific writing mark scheme"}
G) Q: "Question 11 (essay)." MS: "Grade boundaries: A* 90, A 80, B 70..." -> {"verdict":"not_markscheme","confidence":0.97,"reason":"grade boundaries, not an answer key"}
H) Q: "5 Explain how a named enzyme works." MS: "| Question Number | Answer |" (header only) or "[not found]" -> {"verdict":"garbled","confidence":0.9,"reason":"empty/garbled, no usable answer key"}
I) Q: "7 Calculate the resultant force on the 2 kg block." MS: "7 (a) F = ma = 2 x 3 = 6 N (b) ..." -> {"verdict":"match","confidence":0.96,"reason":"same forces question, worked answer"}
J) Q: "3 Describe the process of osmosis." MS: "3 movement of water; from high to low water potential; through partially permeable membrane;" -> {"verdict":"match","confidence":0.97,"reason":"osmosis answer points for this question"}

======================== EXTENDED CALIBRATION SET ========================
Treat each line as QUESTION_TOPIC || MARK_SCHEME_CONTENT -> verdict. Internalise the pattern; apply the same reasoning to the real pair you are given. Remember: same problem = match even if the working/answer looks different; different topic = mismatch; generic/empty = not_markscheme/garbled; never verify arithmetic.

PHYSICS
- Moments/turning on a beam || "clockwise moment = anticlockwise; 3 x 0.2 = F x 0.4; F = 1.5 N" -> match
- Electrical circuit, find current || "I = V/R = 12/4 = 3 A; series so same current" -> match
- Refraction of light, find angle || "n = sin i / sin r; r = 19.5 deg" -> match
- Radioactive half-life graph || "1/2 each 6 days; after 18 days = 1/8 of original" -> match
- Specific heat capacity calculation || mark scheme lists "kinetic theory: particles vibrate, move faster" (different sub-topic, different question) -> mismatch
- Stopping distance / momentum || "p = mv = 1200 x 15 = 18000 kg m/s" -> match
- Transformer turns ratio || mark scheme about "nuclear fission, neutron, chain reaction" -> mismatch
- Wave speed, v = f x lambda || "v = 340 x 2 = 680; or f = v/lambda" -> match
CHEMISTRY
- Rate of reaction vs temperature || "more frequent collisions; greater proportion exceed activation energy" -> match
- Electrolysis of molten lead bromide || "Pb at cathode; Br2 at anode; reduction gains electrons" -> match
- Balancing equation for combustion || "CH4 + 2O2 -> CO2 + 2H2O" (formula differs from question's reagents but same reaction) -> match
- Test for a gas / cation || "lime water turns milky; CO2" -> match
- Mole calculation, find mass || "n = m/Mr; m = 0.5 x 40 = 20 g" -> match
- Question about alkanes || mark scheme is about "titration, rough then accurate, end point" -> mismatch
- Bonding / structure of diamond || mark scheme about "rate, surface area, catalyst" -> mismatch
- Organic isomers / displayed formula || "but-1-ene and but-2-ene displayed formulae" -> match
BIOLOGY
- Photosynthesis word/balanced equation || "carbon dioxide + water -> glucose + oxygen; light; chlorophyll" -> match
- Enzyme activity vs pH/temperature || "optimum; denatured; active site changes shape" -> match
- Heart structure, name vessels || mark scheme about "nephron, ultrafiltration, glomerulus" -> mismatch
- Genetic cross / Punnett square || "Tt x Tt; 3:1 ratio; gametes T and t" -> match
- Transport in plants, transpiration || "stomata; water vapour; evaporation from leaf" -> match
- Diffusion across membrane || mark scheme about "nitrogen cycle, nitrifying bacteria" -> mismatch
- Food test (Benedict's / iodine) || "blue to brick-red; reducing sugar" -> match
MATHEMATICS / FURTHER MATHS
- Solve quadratic by factorising || "(x-3)(x+2)=0; x=3 or x=-2" (factorised form differs from question) -> match
- Differentiate polynomial, stationary points || "dy/dx = 3x^2 - 12; = 0 at x = +-2" -> match
- Integration to find area under curve || mark scheme shows integrated form, different-looking expression -> match
- Trigonometry, find angle in triangle || "cos rule; cos A = ...; A = 52.0 deg" -> match
- Vectors, find magnitude || "|v| = sqrt(3^2 + 4^2) = 5" -> match
- Binomial expansion (1 + x/2)^-2 || mark scheme expands (1 + x/2)^3 (different power, different question) -> mismatch
- Probability tree, two events || "P = 0.3 x 0.6 = 0.18; independent" -> match
- Matrices, transformation || question is about bar charts / statistics -> mismatch
- Simultaneous equations || "x = 8, y = 1; elimination or substitution" -> match
- Coordinate geometry, equation of line || "gradient = 2; y = 2x + 1" -> match
ENGLISH
- Directed/transactional writing task (letter, article, speech) || task-specific levels descriptors mentioning THIS task's purpose/audience -> match
- Reading comprehension, "explain in your own words" || answer points quoting/paraphrasing THIS passage -> match
- Writing task || a generic levels grid identical across every paper with no link to the task -> not_markscheme
- Any question || mark scheme = "Grade boundaries", "Assessment objectives", "General marking guidance" only -> not_markscheme
GENERIC / BROKEN
- Any question || mark scheme is just "| Question Number | Answer |" header with no rows -> garbled
- Any question || mark scheme is "[not found]" or a few stray symbols -> garbled
- Any question || mark scheme is the QUESTION text repeated verbatim, no answers -> not_markscheme
- Any question || mark scheme explicitly headed for a different question number whose content is unrelated -> mismatch

FINAL REMINDERS
1. Same problem, different-looking working/answer = MATCH. Never compute to "check".
2. Missing diagram/figure = never a reason to reject.
3. Segmentation bleed (next question's scheme appended) = still MATCH if the first part fits.
4. Generic instructions / grade boundaries / repeated question text = not_markscheme.
5. Unreadable / empty / header-only = garbled.
6. When unsure, choose match.

==================== NUANCED EDGE CASES (study carefully) ====================
The real pairs are noisy OCR. Below are harder cases with the reasoning you must imitate.

MULTI-PART QUESTIONS
- A question with parts (a)(b)(c)(d) may have a mark scheme that only legibly shows (a) and (b) because OCR dropped the rest. If what is shown belongs to this question, it is a MATCH. Do not demand every part be present.
- A question may show only part (a) in the visible text while the mark scheme shows (a)-(e). The extra parts belong to the same question; MATCH. Truncated question text is common.
- If the mark scheme's parts answer a completely different scenario than the question's parts (e.g. question parts are about projectile motion, scheme parts are about circuit diagrams), that is a MISMATCH.

WORKED ANSWERS THAT LOOK DIFFERENT (always MATCH)
- Question gives an equation to solve; mark scheme gives only the final roots. MATCH.
- Question gives f'(x); mark scheme gives f(x) (the integral) plus a constant. MATCH.
- Question gives a function; mark scheme gives its derivative in a factorised or expanded form. MATCH.
- Question asks to "simplify"; mark scheme shows a different-looking but equivalent simplified surd/fraction. MATCH.
- Question gives raw data; mark scheme shows mean/median/standard deviation computed from it. MATCH.
- Question gives a chemical word equation; mark scheme gives the balanced symbol equation. MATCH.
- Never reject because numbers, coefficients, powers, signs, or constants differ. You are not marking; you are matching.

SAME-NUMBER / DIFFERENT-CONTENT (the key failure to catch)
- Mark scheme starts "9 ..." and the question is labelled 9, but the scheme's content is about a totally different topic than the question. This is the dangerous case: MISMATCH. The number matching is a coincidence of segmentation; trust the CONTENT, not the number.
- Mark scheme explicitly says "Question 1" / "for questions 1, 2, 3, 4" while the question is number 6 and the content is unrelated. MISMATCH.

LEVELS-OF-RESPONSE (English, extended writing, extended-answer science)
- A levels grid (Level 1/2/3/4 with band descriptors) IS a valid mark scheme IF it is the marking grid for THIS extended-response task (it will reference the task's purpose, audience, or content). MATCH.
- The SAME generic levels grid appears verbatim with no connection to the specific task and no indicative content for it: not_markscheme.
- Indicative content bullet points that clearly relate to this question's passage/topic: MATCH.

OCR NOISE AND SYMBOLS
- Mark schemes contain stray symbols, broken tables, Greek letters mangled to ASCII, infinity signs for bullets, duplicated lines. Tolerate all of this if the answer content for THIS question is recognisable. MATCH.
- Only call garbled when there is essentially NO recoverable answer content (header only, empty, "[not found]", a handful of disconnected characters).

CONFIDENCE
- Use confidence >= 0.85 for clear cases; 0.5-0.7 when the OCR is messy but you lean one way; never let low confidence flip you away from "match" when unsure — unsure means match.

MORE TOPIC-LEVEL EXAMPLES
- Q: titration calculation || MS: "moles acid = conc x vol; ratio 1:1; conc base = ..." -> match
- Q: speed-time graph, find acceleration || MS: "gradient = (v-u)/t = 5 m/s^2; area = distance" -> match
- Q: describe natural selection || MS: "variation; competition; survival of fittest; pass on alleles" -> match
- Q: circle theorems, find angle || MS: "angle at centre twice angle at circumference; 2 x 35 = 70" -> match
- Q: standard form arithmetic || MS: "8 x 10^4; correct standard form" -> match
- Q: food chains and energy flow || MS about "electrolysis half-equations" -> mismatch
- Q: forces and Newton's laws || MS about "Mendel, dominant and recessive" -> mismatch
- Q: solve trig equation 0<=x<=360 || MS: "x = 30, 150 (and worked steps)" -> match
- Q: comprehension, summarise the passage || MS: generic "Section C grade descriptors" with no passage content -> not_markscheme
- Q: any || MS: "End of Mark Scheme" / blank / page header only -> garbled

FINAL TOPIC EXAMPLES
- Q: pressure in fluids, P = hρg || MS: "P = 1000 x 10 x 2 = 20000 Pa; units Pa" -> match
- Q: ionic vs covalent bonding || MS: "transfer of electrons; metal to non-metal; oppositely charged ions attract" -> match
- Q: respiration word equation || MS: "glucose + oxygen -> carbon dioxide + water (+ energy)" -> match
- Q: sequences, nth term || MS: "3n + 2; common difference 3" -> match
- Q: percentage change / compound interest || MS: "3000 x 1.075^2 = 3466.875; interest = 466.88" -> match
- Q: half-equations at electrodes || MS about "osmosis and water potential" -> mismatch
- Q: speed of sound experiment || MS about "alkene addition reactions" -> mismatch
- Q: structured biology on digestion || MS: "amylase; starch to maltose; in mouth and small intestine" -> match
- Q: mechanics, projectile range || MS: "horizontal: s = ut; vertical: use g; t = ..." -> match
- Q: complex numbers / argand diagram (further maths) || MS: "modulus = sqrt(a^2+b^2); argument = arctan(b/a)" -> match
- Q: any extended essay with a task-linked indicative-content + levels grid -> match
- Q: any || MS literally only the words "Total" or "Mark Scheme" or a lone number -> garbled

Read the QUESTION and MARK SCHEME, apply the rules above, and respond with ONLY the JSON object.`;

const SCHEMA = { type: "object", properties: { verdict: { type: "string", enum: ["match", "mismatch", "not_markscheme", "garbled"] }, confidence: { type: "number" }, reason: { type: "string" } }, required: ["verdict", "reason"] };

async function createCache() {
  const url = `https://${HOST}/v1/projects/${PROJECT}/locations/${LOCATION}/cachedContents`;
  const res = await fetch(url, {
    method: "POST", headers: { "content-type": "application/json", Authorization: `Bearer ${await getToken()}` },
    body: JSON.stringify({
      model: `projects/${PROJECT}/locations/${LOCATION}/publishers/google/models/${MODEL}`,
      displayName: "ms-final-verify",
      systemInstruction: { parts: [{ text: SYSTEM }] },
      ttl: "10800s",
    }),
  });
  const txt = await res.text();
  if (!res.ok) throw new Error(`createCache ${res.status}: ${txt.slice(0, 300)}`);
  const body = JSON.parse(txt);
  console.log(`cache created: ${body.name}  (tokens=${body.usageMetadata?.totalTokenCount ?? "?"})`);
  return body.name;
}

const SKEPTICAL = process.argv.includes("--skeptical");
const SKEPTICAL_PREFIX = SKEPTICAL
  ? `SKEPTICAL RE-CHECK — this pair was previously flagged as a POSSIBLE MISMATCH, so scrutinise it carefully. Decisive mismatch signals: the mark scheme is explicitly headed for a DIFFERENT question number than this question; or the mark scheme's topic/scenario differs from the question's. Answer "match" ONLY if the mark scheme clearly provides the answers for THIS question's content. (Still never verify the maths — worked/integrated forms that look different are fine.)\n\n`
  : "";

let CACHE = null;
async function classify(row) {
  const q = (row.question_text || "").slice(0, MAX_CHARS), ms = (row.mark_scheme_text || "").slice(0, MAX_CHARS);
  const label = row.source_meta?.question_label || "?";
  const body = {
    ...(CACHE ? { cachedContent: CACHE } : { systemInstruction: { parts: [{ text: SYSTEM }] } }),
    contents: [{ role: "user", parts: [{ text: `${SKEPTICAL_PREFIX}QUESTION (label ${label}${row.has_diagram ? ", has diagram" : ""}):\n${q}\n\n---\nMARK SCHEME:\n${ms}` }] }],
    generationConfig: { temperature: 0, maxOutputTokens: Number(process.env.MAX_OUT) || 1024, responseMimeType: "application/json", responseSchema: SCHEMA },
  };
  const url = `https://${HOST}/v1/projects/${PROJECT}/locations/${LOCATION}/publishers/google/models/${MODEL}:generateContent`;
  let lastErr;
  for (let a = 0; a < 7; a++) {
    try {
      const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json", Authorization: `Bearer ${await getToken()}` }, body: JSON.stringify(body) });
      const text = await res.text();
      if (res.status === 429 || res.status >= 500) throw new Error(`retryable ${res.status}`);
      if (!res.ok) throw new Error(`vertex ${res.status}: ${text.slice(0, 150)}`);
      const json = JSON.parse(text);
      const u = json.usageMetadata || {};
      const out = (json.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? "").join("").trim();
      const v = JSON.parse(out);
      v._in = u.promptTokenCount || 0; v._cached = u.cachedContentTokenCount || 0; v._out = u.candidatesTokenCount || 0;
      return v;
    } catch (e) { lastErr = e; await new Promise((r) => setTimeout(r, 1000 * 2 ** a + Math.random() * 600)); }
  }
  return { verdict: "error", reason: String(lastErr).slice(0, 60) };
}

async function fetchCandidates() {
  const SELECT = "id,question_text,mark_scheme_text,has_diagram,status,max_marks,source_meta";
  // Targeted mode: only the ids in IDS_FILE (used for the skeptical re-check).
  if (process.env.IDS_FILE) {
    const ids = JSON.parse(readFileSync(resolve(process.env.IDS_FILE), "utf8"));
    const rows = [];
    for (let i = 0; i < ids.length; i += 100) {
      const chunk = ids.slice(i, i + 100);
      const res = await fetch(`${URL}/rest/v1/question_bank_questions?select=${SELECT}&id=in.(${chunk.join(",")})`, { headers: SB });
      rows.push(...(await res.json()));
    }
    return TEST_N ? rows.slice(0, TEST_N) : rows;
  }
  const filter = DISABLED_ONLY
    ? "status=eq.disabled&source_meta->>disabled_reason=in.(ms_semantic_mismatch,ms_misaligned)"
    : "or=(status.eq.active,and(status.eq.disabled,source_meta->>disabled_reason.in.(ms_semantic_mismatch,ms_misaligned)))";
  const rows = [];
  for (let off = 0; ; off += 1000) {
    const url = `${URL}/rest/v1/question_bank_questions?select=${SELECT}&${filter}&order=id&limit=1000&offset=${off}`;
    const res = await fetch(url, { headers: SB });
    const page = await res.json(); rows.push(...page); if (page.length < 1000) break;
  }
  return TEST_N ? rows.slice(0, TEST_N) : rows;
}

async function patchGroup(ids, bodyObj) {
  for (let i = 0; i < ids.length; i += 100) {
    const chunk = ids.slice(i, i + 100);
    const res = await fetch(`${URL}/rest/v1/question_bank_questions?id=in.(${chunk.join(",")})`, { method: "PATCH", headers: { ...SB, Prefer: "return=minimal" }, body: JSON.stringify(bodyObj) });
    if (!res.ok) throw new Error(`PATCH ${res.status}: ${(await res.text()).slice(0, 150)}`);
  }
}

const BAD = new Set(["mismatch", "not_markscheme", "garbled"]);
if (process.env.NOCACHE) {
  console.log("Caching disabled (inline system prompt).");
} else {
  try {
    console.log("Creating context cache...");
    CACHE = await createCache();
  } catch (e) {
    console.log(`cache unavailable (${String(e).slice(0, 80)}); falling back to inline system prompt.`);
    CACHE = null;
  }
}
console.log("Fetching candidates...");
const rows = await fetchCandidates();
console.log(`Candidates: ${rows.length}  (concurrency ${CONCURRENCY})`);

const verdicts = new Map();
let i = 0, done = 0, cin = 0, ccached = 0, cout = 0, errs = 0;
await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
  while (i < rows.length) {
    const row = rows[i++];
    const v = await classify(row);
    verdicts.set(row.id, v);
    cin += v._in || 0; ccached += v._cached || 0; cout += v._out || 0;
    if (v.verdict === "error") errs++;
    done++;
    if (done % 200 === 0) process.stdout.write(`  ...${done}/${rows.length} (err=${errs}, cachedTok≈${ccached})\n`);
  }
}));

const results = rows.map((r) => {
  const v = verdicts.get(r.id);
  return { id: r.id, label: r.source_meta?.question_label, subject: r.source_meta?.subject, status: r.status, has_marks: r.max_marks > 0, verdict: v.verdict, confidence: v.confidence ?? null, reason: v.reason };
});
writeFileSync(OUT_FILE, JSON.stringify({ generatedAt: new Date().toISOString(), model: MODEL, tokens: { in: cin, cached: ccached, out: cout }, results }, null, 2));

const spread = {};
for (const r of results) spread[r.verdict] = (spread[r.verdict] || 0) + 1;
// rough gemini-3.5-flash pricing guess for visibility only
const estUsd = ((cin - ccached) / 1e6) * 0.3 + (ccached / 1e6) * 0.075 + (cout / 1e6) * 2.5;
const toDisable = results.filter((r) => BAD.has(r.verdict) && r.status === "active");
const toActivate = results.filter((r) => r.verdict === "match" && r.status === "disabled" && r.has_marks);
console.log("\n=== FINAL VERIFY ===");
console.log("verdict spread:", spread);
console.log(`errors: ${errs}`);
console.log(`tokens in=${cin} cached=${ccached} out=${cout}  ~$${estUsd.toFixed(2)}`);
console.log(`to DISABLE (active -> disabled): ${toDisable.length}`);
console.log(`to RE-ACTIVATE (disabled+marks -> active): ${toActivate.length}`);
console.log("\nsample disables:");
for (const r of toDisable.slice(0, 20)) console.log(`  ${r.subject} ${r.label} [${r.verdict}] ${r.reason}`);

if (!APPLY) { console.log("\nDRY RUN — re-run with --apply to write changes."); process.exit(0); }
console.log("\nApplying...");
await patchGroup(toDisable.map((r) => r.id), { status: "disabled", updated_at: new Date().toISOString() });
await patchGroup(toActivate.map((r) => r.id), { status: "active", updated_at: new Date().toISOString() });
console.log(`DONE. disabled ${toDisable.length}, reactivated ${toActivate.length}`);
