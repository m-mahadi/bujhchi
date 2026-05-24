# 08 - Mobile Grading Prototype Build Prompt

## Purpose

Use this prompt when handing the Phase -1 prototype to a coding agent.

Do not paste API keys into source code or chat history that will be committed. Put them in local env files only.

## Copy-paste prompt

```txt
You are building Bujhchi Phase -1: an Expo mobile grading prototype.

Read these docs first:
- D:\bujhchi\design
- D:\bujhchi\implementation\README.md
- D:\bujhchi\implementation\00-grading-prototype.md
- D:\bujhchi\implementation\01-build-order.md
- D:\bujhchi\implementation\02-repo-and-module-system.md
- D:\bujhchi\implementation\06-past-paper-corpus.md
- D:\bujhchi\implementation\07-grading-prompt-and-llm-plan.md

Important corpus:
- D:\bujhchi\reference\past-papers

Build only the Phase -1 prototype. Do not build the full Bujhchi platform, payments, Supabase Auth, RLS, teacher dashboards, admin, or production Storage.

Architecture:
- Create or use a TypeScript monorepo.
- Build `apps/grading-prototype-mobile` as an Expo app.
- Build `apps/grading-prototype-api` as a local Node/TypeScript API/proxy.
- Build `packages/domain/src/paper-processing` as pure library code.
- Build `packages/domain/src/grading` as pure library code.
- Build provider adapters outside domain code.
- Do not put Mistral, Vertex, or Gemini SDKs/API keys inside the Expo app.
- Expo calls the local prototype API for OCR and grading.

Secrets:
- Use local env vars only.
- Expected env names:
  - `MISTRAL_API_KEY`
  - `VERTEX_API_KEY` or the Vertex credential variables required by the chosen Google SDK
  - `VERTEX_PROJECT_ID`
  - `VERTEX_LOCATION`
  - `GEMINI_GRADING_MODEL=gemini-3.1-flash-lite`
- Add `.env.example` with placeholders.
- Add ignore rules so real env files and local run payloads are not committed.

Mobile app workflow:
1. Student uploads/selects a question paper PDF.
2. Student uploads/selects a mark scheme PDF.
3. App sends both files to local API.
4. API hashes files and uses Mistral OCR once per file hash.
5. API segments the QP into question items.
6. API segments the MS into mark-scheme/rubric items.
7. API matches QP items to MS items with confidence and ambiguity flags.
8. App shows a question navigator.
9. Student can skip questions, jump from Q1 to Q10, come back, and preserve draft answer scans per question.
10. For a question, app opens a document scanner.
11. Android scanner should use Google ML Kit Document Scanner through an Expo dev-build/native-module path.
12. Keep scanner behind a `DocumentScannerPort` so iOS can later use VisionKit or another implementation.
13. Student can scan multiple answer pages/images per question, retake, reorder, and remove scans.
14. Student taps grade for one question.
15. API sends only the current question item, matching MS slice, and answer scans to Vertex/Gemini.
16. Default model is `gemini-3.1-flash-lite`.
17. API validates strict JSON output and returns marks, feedback, weak points, evidence notes, confidence, cost, latency, prompt/model/schema metadata.

Cost controls:
- Never send the whole paper to Gemini for every answer.
- Use Mistral OCR once per QP/MS file hash.
- Cache OCR output.
- Cache paper segmentation and QP/MS matching.
- Cache prepared question context.
- Grade one question at a time.
- Set hard output token limits.
- Track estimated cost and latency for every Mistral and Gemini call.
- Add a per-session run cap.
- No multi-sample self-consistency by default.
- Store raw provider payloads only when an explicit local debug flag is enabled.

Domain boundaries:
- `paper-processing` owns OCR-normalized page types, question item schema, mark-scheme item schema, segmentation, matching, ambiguity flags.
- `grading` owns grading input/output schemas, prompt selection, result validation, weak-point normalization, provider port, and cost/reproducibility metadata.
- `integrations` or the prototype API owns Mistral and Vertex/Gemini adapters.
- UI must not contain grading rules.
- Provider adapters must not import React.
- Domain code must not import provider SDKs, filesystem, Supabase, or HTTP route code.

Output schema:
- status
- score_awarded
- score_max
- marking_mode
- rubric_breakdown[]
- student_feedback
- weak_points[]
- evidence_notes
- confidence
- needs_human_review_reason
- source_refs[]
- model
- prompt_version
- schema_version
- input_hashes
- estimated_cost
- latency_ms

Required UI screens:
- Paper setup: choose QP/MS, upload/OCR status, OCR cache hit/miss.
- Segmentation review: list detected questions, matched MS confidence, manual label correction if needed.
- Question navigator: jump/skip/return state.
- Answer scanner: scan multiple pages, reorder/remove, preview.
- Grading result: marks, feedback, weak points, evidence, confidence, debug-safe metadata.
- Run history: previous runs with cost/latency/prompt/model/schema hashes.

Validation:
- Use the PDFs in `D:\bujhchi\reference\past-papers`.
- Test at least one question from each available subject profile.
- Confirm Bangla/math notation failures are handled with ambiguity/manual-review flags instead of fake certainty.
- Confirm API keys are not present in mobile bundle/source.
- Confirm repeated QP/MS upload uses cached OCR/segmentation.
- Confirm grading request contains only one question, its MS slice, and that question's answer scans.

After implementation, report:
- files changed;
- how to run the local API;
- how to run the Expo dev build;
- where env vars go;
- what works;
- what is stubbed;
- observed OCR/grading cost logs;
- next recommended improvement.
```
