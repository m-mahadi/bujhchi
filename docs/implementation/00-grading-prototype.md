# 00 - Grading Prototype

## Purpose

Build this before the full platform.

Bujhchi's core risk is whether AI can grade a student answer reliably from:

- a question paper;
- a mark scheme;
- the student's answer image/PDF;
- the selected question or answerable item.

If this loop does not work well enough, payment, dashboards, mobile apps, and admin tooling do not matter yet.

## Decision

Create a working grading prototype before Phase 0 platform implementation.

This is not a separate product and not a disposable hack. It is the first consumer of the future `grading` module's public interface.

## Prototype scope

The prototype should do only this:

1. run as an Expo mobile app, not a desktop-only tool;
2. let a student upload one question paper file;
3. let a student upload one mark scheme file;
4. OCR the question paper and mark scheme with Mistral OCR;
5. split the paper into navigable question items and matching mark-scheme slices;
6. let the student move question-by-question, skip ahead, jump from Q1 to Q10, and return later;
7. open a document scanner for each question answer;
8. allow multiple scanned answer pages/images per question;
9. grade one selected question at a time from the question slice, mark-scheme slice, and answer scans;
10. show structured marks, feedback, weak points, confidence, and debug-safe metadata;
11. save a local evaluation record for comparison across prompt/model changes.

The current source corpus is documented in `06-past-paper-corpus.md`.

Prompt, eval, model-routing, and cost-control rules are detailed in `07-grading-prompt-and-llm-plan.md`.

## Out of scope

- Supabase Auth;
- RLS;
- teacher/student accounts;
- payments;
- credits;
- class dashboards;
- push notifications;
- production Storage;
- admin support tools.

The prototype does not need teacher assignment dashboards. It is proving the student self-practice capture and grading engine first.

## Prototype architecture

Use the same modular shape we want in production:

```txt
apps/
  grading-prototype-mobile/
    src/
      app/
      screens/
      scanner/
      uploads/
      question-session/
      api-client/
      local-cache/
  grading-prototype-api/
    src/
      routes/
      local-store/
      ocr/
      grading/
      adapters/

packages/
  domain/
    src/
      paper-processing/
        index.ts
        types.ts
        schemas.ts
        segmentation.ts
        matching.ts
        internal/
      grading/
        index.ts
        types.ts
        schemas.ts
        rules.ts
        prompts/
        evals/
        internal/
  integrations/
    src/
      ocr/
        mistral-ocr-provider.ts
      ai/
        grading-provider-port.ts
        vertex-gemini-grading-provider.ts
        fake-provider.ts
```

The Expo app may own messy mobile UI, navigation, scanner UX, and local draft state. It must not own OCR rules, question segmentation rules, grading rules, provider SDKs, or provider secrets.

The local prototype API/proxy owns:

- Mistral OCR calls;
- Vertex/Gemini grading calls;
- provider API keys and credentials;
- file hashing;
- paper segmentation cache;
- local run history;
- cost logging.

The `grading` module owns:

- input schemas;
- normalized grading context;
- prompt selection;
- output schema;
- result validation;
- weak-point normalization helpers;
- grading adapter interface;
- cost/reproducibility metadata shape.

The `paper-processing` module owns:

- normalized OCR page structures;
- question item schemas;
- mark-scheme item schemas;
- QP/MS matching helpers;
- confidence and ambiguity flags;
- segmentation validation.

Provider SDK code lives in `packages/integrations` or the local prototype API during the earliest spike, not inside grading core and never inside Expo client code. If the prototype adapters work, promote them into `packages/integrations` before Phase 0 so the worker can reuse them.

## App shape

Build an Expo mobile prototype with a small local API/proxy.

Recommended:

- `apps/grading-prototype-mobile`: Expo app;
- `apps/grading-prototype-api`: local Node/TypeScript API for secrets, OCR, grading, cache, and run records;
- optional CLI runner for eval batches against the same local API;
- local filesystem or SQLite run storage under an ignored `runs/` folder;
- no Supabase dependency;
- no production auth;
- no service-role credentials;
- no provider API keys in Expo public config or mobile source.

The mobile prototype should let the student:

- choose QP PDF;
- choose mark scheme PDF;
- send QP/MS to the local prototype API for Mistral OCR;
- review the detected question list;
- jump to any question;
- skip a question without blocking the session;
- return to a skipped question;
- open the answer scanner for the current question;
- scan one or more answer pages/images;
- retake, reorder, or remove answer scans;
- choose subject profile;
- run grading for one question at a time;
- inspect structured result, rendered pages, prompt metadata, cost, latency, and validation errors;
- save the run into local eval history.

The scanner flow should use a native document-scanner abstraction. Android should use Google ML Kit Document Scanner where practical. Expo Go is not enough for this; use an Expo development build or config-plugin/native-module path. Keep the scanner behind a `DocumentScannerPort` so iOS can later use a VisionKit-compatible implementation or another scanner without changing grading.

## Public grading interface

The prototype should call a library-style interface:

```ts
preparePaperSession({
  questionPaperFile,
  markSchemeFile,
  subjectProfile,
  ocrProvider
}) -> PaperSession

gradeAnswer({
  questionItem,
  markSchemeItem,
  answerEvidence,
  options,
  adapter
}) -> GradeAnswerResult
```

The exact names can change during implementation, but the boundary must remain:

- caller passes normalized inputs;
- paper-processing core validates OCR output and prepares navigable question items;
- grading core validates and prepares the per-question grading request;
- adapter calls the AI provider;
- grading core validates provider output;
- caller receives a typed result.

## Input contract

Use a normalized input shape, even in the prototype:

```txt
GradingInput
  subject_profile
  paper_code
  target_question
  question_context
    question_item_id
    source_file_id
    selected_pages
    extracted_text
    rendered_page_images
  mark_scheme_context
    mark_scheme_item_id
    source_file_id
    selected_pages
    extracted_text
    rendered_page_images
    mark_scheme_kind
  answer_evidence
    source_file_id
    selected_pages_or_images
    rendered_images
    extracted_text_if_any
  grading_options
    strictness
    allow_follow_through
    require_working
    language
```

Do not pass whole PDFs into grading. OCR the uploaded QP/MS once, cache the segmented paper session, then grade with only:

- the current question item;
- the matching mark-scheme slice;
- the current question's answer scans;
- minimal neighboring context when the mark scheme requires it.

## Required output shape

Every prototype run should produce structured output:

```txt
status: completed | input_unreadable | invalid_input | system_failed | needs_human_review
score_awarded
score_max
rubric_breakdown
student_feedback
weak_points
evidence_notes
confidence
marking_mode
model
prompt_version
schema_version
input_hashes
estimated_cost
latency_ms
```

Do not rely only on pretty feedback text. The full product needs durable grading facts.

## Marking modes

The prototype must support five marking modes because the real corpus uses all of them:

| Mode | Used by | Requirement |
|---|---|---|
| `exact_short_answer` | Bangla, English AO1, Physics | Award against acceptable/reject answers and meaning-equivalent variants |
| `levels_based_response` | Bangla writing/translation, English analysis/writing | Pick band/level first, then mark within band with descriptor evidence |
| `math_method_marks` | Mathematics B, Further Pure Maths | Separate M/A/B marks, working, follow-through, exactness, rounding |
| `science_point_marks` | Physics | Award independent marking points, calculations, units, diagrams |
| `unclassified_manual_review` | Any uncertain case | Produce safe notes but no confident mark |

The selected subject profile may suggest a default mode, but the operator can override it per eval case.

## Subject profiles

Create subject profiles from the actual corpus:

```txt
bangla_4ba0_paper1
english_4eb1_paper1
maths_b_4mb1_paper1
physics_4ph1_1p
further_pure_4pm1_paper1
```

Each profile should define:

- expected language;
- total paper marks;
- common marking modes;
- whether source booklet context may be needed;
- whether diagrams/formulae are common;
- whether method marks/follow-through matter;
- whether exact answers and rounding rules matter;
- known PDF extraction risks.

## PDF and image handling

The prototype must treat PDFs and answer scans as visual documents.

Pipeline:

1. hash the uploaded QP/MS files;
2. OCR QP/MS with Mistral OCR;
3. store OCR markdown/structured page data in the local cache;
4. segment QP into question items;
5. segment MS into answer/rubric items;
6. match question items to mark-scheme items with confidence;
7. preserve source page numbers and OCR confidence/ambiguity;
8. scan answer evidence through the mobile document scanner;
9. normalize answer scan orientation/crop where possible;
10. hash answer images;
11. send only the needed question, mark-scheme, and answer evidence to the grading provider;
12. keep raw local files out of logs;
13. store only paths/hashes and debug-safe metadata in local run records.

This is required because Bangla and mathematics notation do not extract cleanly enough to trust text alone.

Mistral OCR is used for QP/MS structure extraction. Direct answer-image grading remains required because handwritten answers, calculations, crossed-out work, diagrams, and layout may not survive OCR reliably.

## Prompt strategy

Use a small prompt registry from the start:

```txt
packages/domain/src/grading/prompts/
  registry.yaml
  exact-short-answer.v1.md
  levels-based-response.v1.md
  math-method-marks.v1.md
  science-point-marks.v1.md
```

The full prompt governance and cost plan lives in `07-grading-prompt-and-llm-plan.md`.

Each prompt must demand:

- strict JSON output;
- mark scheme first, not generic knowledge;
- evidence from the student answer;
- no invented marks;
- explicit uncertainty;
- `needs_human_review` when context is insufficient.

## Provider strategy

The prototype may use controlled real provider calls because its job is to test grading quality.

Rules:

- one provider adapter interface;
- one OCR provider implementation at a time, starting with Mistral OCR;
- one grading provider implementation at a time, starting with Vertex/Gemini;
- default grading model for this prototype: `gemini-3.1-flash-lite`;
- no provider SDK in `packages/domain`;
- no provider SDK or API key in `apps/grading-prototype-mobile`;
- retry only for system failures;
- record model, latency, token/image usage, and estimated cost;
- cap eval runs per session;
- store raw provider payloads only in local ignored debug files if explicitly enabled.

## Evaluation set

Create a tiny manual eval set from `D:\bujhchi\reference\past-papers`:

- 5 easy/full-credit answers;
- 5 medium/partial answers;
- 5 weak answers;
- 3 unreadable or bad-image answers;
- 2 mark-scheme ambiguity cases;
- at least one case for each subject profile.

Each eval case should include:

- question paper input;
- mark scheme input;
- answer input;
- expected rough score range;
- notes on what a human would look for.

Eval result metrics:

- OCR page success rate;
- QP question segmentation accuracy;
- MS segmentation accuracy;
- QP/MS match confidence;
- schema pass rate;
- mark within expected range;
- adjacent-band tolerance for levels-based answers;
- method-mark correctness;
- unit/rounding correctness;
- evidence quality;
- hallucinated criterion count;
- `needs_human_review` correctness;
- cost per graded answer;
- latency per graded answer.

## Success criteria

The prototype is successful when:

- it can grade real-looking answer images against a real question paper and mark scheme;
- output is structured enough to persist later as `grade_results`;
- failures are classified as input-side or system-side;
- prompt/model changes can be compared against the eval set;
- QP/MS OCR and segmentation produce a usable question navigator;
- students can skip, jump, and return across questions without losing scans;
- answer scans can include multiple pages per question;
- the grading module can be reused by the future worker without rewriting the core logic;
- math/science cases usually land within 1 mark of the expected human range on the eval set;
- levels-based language responses usually land in the same or adjacent band with defensible evidence;
- short-answer cases correctly respect accept/reject lists and first-answer rules.

## Failure criteria

Stop and redesign grading before building the platform if:

- marks are consistently unstable across repeated runs;
- QP/MS segmentation cannot reliably map questions to mark-scheme slices;
- outputs cannot be forced into a reliable schema;
- the model frequently ignores the mark scheme;
- feedback is plausible but not evidence-based;
- cost per answer is too high for the pricing model;
- answer image quality makes grading unreliable without a better capture/preprocessing flow.

## After prototype

If the prototype works, move into Phase 0.

Carry forward:

- paper-processing schemas;
- QP/MS segmentation and matching lessons;
- grading schemas;
- prompt registry draft;
- eval cases;
- fake/local adapter pattern;
- provider adapter interface;
- result metadata shape.

Do not carry forward:

- messy prototype UI;
- local-only file paths;
- raw provider payload logs;
- one-off prompt strings outside the registry.
