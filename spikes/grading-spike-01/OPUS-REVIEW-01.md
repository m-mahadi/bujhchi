## 1. Right core risk?

Mostly yes — for a multimodal grading product, "can the model defensibly mark a real handwritten answer against a real mark scheme" is the load-bearing question, and the spike points at it. But it bundles 4 sub-risks (find question, find MS section, transcribe handwriting, award marks) into a single end-to-end call with no way to attribute failure. The contract partially mitigates this via `question_found` / `mark_scheme_found` / `student_answer_transcription`, which is good. The bigger gap is that there is no notion of *ground truth* — without a few human-marked answers to compare against, the spike can only tell you whether output *looks* trustworthy, which is exactly the failure mode (`SPIKE-BRIEF.md:62`) you say would kill the concept.

## 2. Three conceptual weaknesses

1. **Transcription and grading happen in one shot.** The model sees the mark scheme *and* the handwriting simultaneously and emits both fields together. That gives it every incentive to "read" the messy answer as the canonical MS wording — hallucinated transcription silently inflates marks. Nothing in the prompt forces the breakdown rationales to quote the transcription rather than the MS.
2. **`confidence` is an uncalibrated self-report elevated to a contract field.** A free 0–1 number from an LLM is noise; worse, it will be used as a trust signal. Either drop it for the spike, or replace with 2–3 anchored buckets ("defensible", "borderline", "guessing"). The `normalizeResult` clamp (`server.js:212`) only catches range errors, not calibration.
3. **MS structural fidelity is unenforced.** `marking_breakdown[].criterion` is a free string, so there's no audit that the model actually walked the MS's marking points (M1/A1/B1, dependent marks, ECF, mark caps, "only if" rules, list/first-N rules). The prompt says "use the mark scheme as authoritative" but lets the model paraphrase the rubric into its own bullets — exactly where plausible-sounding-but-unsupported marks (`SPIKE-BRIEF.md:65`) come from.

## 3. Change now vs. wait

**Change before testing real papers:**
- Assemble 5–10 real answers with a teacher's awarded marks. Without this the spike has no signal — you cannot distinguish "trustworthy" from "confidently wrong".
- Make the prompt order transcription → grading, and require each `marking_breakdown` item to cite (a) the MS point identifier and (b) the span of transcribed text it credits. This is the cheapest defense against hallucinated credit.
- Either drop `confidence` or anchor it to discrete buckets.
- Add a one-line instruction that unlisted-but-equivalent answers *may* earn credit (Cambridge stance), and that omissions are not penalised (Pearson). Currently the prompt leans stricter than the actual guidance.

**Wait:**
- Preprocessing (deskew/contrast), multi-page answers, batch grading, teacher override UI, student accounts, payments — already correctly punted.
- The `problem_areas` weak-point taxonomy — let it stay free-text for now; don't structure it until you've seen what real failures cluster around.
- Levels-based grading depth — note it as an open risk but don't tune until point-based works.

## 4. Marking nuance the prompt misses

The research file flags equivalent-wording and positive-marking — both are in the prompt. The omissions:

- **ECF / "error carried forward"** — standard on Cambridge and Pearson science/maths papers. A wrong earlier step should not block marks on consequent steps. The prompt has no concept of this.
- **Dependent marks** (e.g. "A1 dep on M1") and **mark caps / "max 2"** rules — the model isn't asked to detect or honour them.
- **Examiner shorthand**: ORA (or reverse argument), OWTTE (or words to that effect), BOD (benefit of doubt), AW (alternative wording), ISW (ignore subsequent working). These are the *explicit* signals in a MS for where equivalence is authorized. "Accept equivalent wording" as a blanket rule is weaker than the MS's own per-point licensing — and risks both over- and under-crediting.
- **List rules / "first N only"** for questions where students write extra answers.
- **Levels-based best-fit**: the prompt says "apply cautiously" but doesn't require the model to quote the level descriptor and justify placement, which is the whole substance of levels marking.

Bottom line: the spike is pointed at the right wall, but as written it will tell you the model produces *plausible* grading outputs, not whether it produces *correct* ones. Fix that — eval set, transcription-then-grade ordering, MS-point citations — before showing it real papers.
