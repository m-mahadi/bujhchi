# Block 20 - Question + Mark Scheme Extraction From PDFs - Mini-Spec

owner: Monir
mode: 🔴 Rigorous
depends_on: Block 06 (real grading/model research), Block 19 (assignment create + private PDF upload)
last_planned: 2026-06-01
status: draft

> Rigorous block contract pack. Do not implement until this spec has had an adversarial review and all critical ambiguity is resolved. This block creates the extraction contract and pure domain orchestration for `extractMaterials()`. It must not publish assignments, create deliveries, charge credits, grade answers, expose mark schemes to students, or create student submissions.

---

## 0. Boundary Decisions

### Decision A - `packages/domain` stays pure

The likely surface is `extractMaterials()` in `packages/domain/src/assignments/`, but the assignments compass forbids `@bujhchi/db`, provider SDKs, storage SDKs, and app/UI imports from pure domain code. Therefore Block 20 implements `extractMaterials()` as a pure orchestration function with injected ports:

- `loadPdfPages` - supplied by a future server/worker adapter; fetches private storage bytes, verifies PDF shape, counts/renders pages.
- `extractQuestionStructure` - supplied by a future AI provider adapter; extracts question text/marks/page numbers from question-paper images.
- `extractMarkSchemeText` - supplied by a future AI provider adapter; extracts per-question mark-scheme text from mark-scheme images using the question list as context.
- `recordAiProviderCall` - supplied by a future persistence adapter; records one `ai_provider_calls` row per AI extraction call.

Block 20 does not import Supabase, Storage, Vertex, or `packages/db`. The function enforces the contract around those injected ports: page caps, provider output validation, mark-scheme alignment, cost aggregation, retry/error classification, and no sensitive leakage.

### Decision B - The page cap is enforced at extraction start, not Block 19 upload intent

`design/99999-build-order.md` says PDFs over 30 pages are rejected "at Block 19 upload time", but Block 19 intentionally minted signed upload URLs without reading PDF bytes and has already been accepted. Without adding a finalize endpoint or changing the upload flow, Block 20 cannot know page count at upload intent time.

Block 20 therefore rejects over-30-page PDFs before any AI extraction call, as soon as the injected PDF loader can count pages. A future API/UI caller must surface that as the teacher-facing "upload/extraction failed: PDF is too long" error. This keeps Block 20 honest without widening Block 19.

### Decision C - Question extraction precedes mark-scheme alignment

The build order says "two parallel extractions" but also says mark-scheme extraction receives the extracted question list as context. The implementable contract is:

1. Load both PDFs, enforcing the 30-page cap per file before AI calls.
2. Extract question structure from the question paper.
3. Extract mark-scheme text from the mark scheme using the extracted question list as alignment context.
4. Merge into `ExtractedQuestion[]`.

The two AI calls remain distinct for cost tracking and failure classification.

---

## 1. Problem Statement

Teachers upload one question paper PDF and one mark scheme PDF in Block 19. Block 20 must produce a teacher-reviewable draft extraction that pairs every question with:

- a stable display order;
- the question number shown on the paper;
- question text, including diagram descriptions when needed;
- maximum marks;
- source page numbers from the question paper;
- the matching mark-scheme text for that question.

The output feeds Block 21's teacher confirmation UI and later Block 22's student-safe `questions_snapshot` plus worker-only `delivery_grading_snapshot`. The mark scheme must never be treated as student-safe.

---

## 2. Public Surface

New stable domain surface:

```ts
export async function extractMaterials(
  input: ExtractMaterialsInput,
  deps: ExtractMaterialsDependencies,
): Promise<ExtractMaterialsResult>
```

New exported types from `packages/domain/src/assignments/index.ts`:

```ts
export interface ExtractMaterialsInput {
  assignment_id: string;
  question_paper_storage_path: string;
  mark_scheme_storage_path: string;
}

export interface ExtractedQuestion {
  display_order: number;
  question_number: string;
  question_text: string;
  max_marks: number;
  raw_page_numbers: number[];
  mark_scheme_text: string;
}

export interface ExtractMaterialsResult {
  assignment_id: string;
  questions: ExtractedQuestion[];
  needs_review: boolean;
  pages_processed: number;
  estimated_cost_paisa: number;
}
```

Supporting exported dependency and error types are allowed because they are required to call the function safely:

- `ExtractMaterialsDependencies`
- `MaterialPdfLoader`
- `QuestionStructureExtractor`
- `MarkSchemeTextExtractor`
- `AiProviderCallRecorder`
- `ExtractMaterialsError`
- `ExtractMaterialsErrorCode`
- constants: `MATERIAL_PDF_PAGE_LIMIT = 30`, `MATERIAL_EXTRACTION_SCHEMA_VERSION = 1`

No HTTP route, RPC, queue, migration, or UI surface is created in this block.

---

## 3. Allowed Paths

Implementation may create/edit only:

```text
packages/domain/src/assignments/index.ts
packages/domain/src/assignments/README.md
packages/domain/tests/extract-materials.test.ts
docs/workflows/block-20-question-mark-scheme-extraction-mini-spec.md
docs/ai/consumer-registry.yaml
docs/ai/compass/assignments.md
docs/ai/compass/storage.md
docs/ai/compass/grading.md
docs/ai/block-status.md
AGENTS.md
packages/db/README.md
```

Docs/registry files are edited only after implementation is accepted. `packages/db/README.md` changes only if the docs need to mention that Block 20 has no migration.

Out-of-scope unless this spec is explicitly amended:

- `apps/web/**`
- `apps/mobile/**`
- `apps/worker/**`
- `packages/integrations/**`
- `packages/contracts/**`
- `packages/db/src/types.ts`
- `supabase/migrations/**`
- `reference/**`

---

## 4. Non-Goals

Do not build or pre-stage:

- Block 21 teacher confirmation UI or `POST /api/v1/assignments/:id/confirm-questions`.
- Block 22 publish/delivery/submission-slot creation.
- Any `assignment_questions` write.
- Any `assignments.draft_extraction` or `extraction_status` DB update.
- Any `delivery_grading_snapshot` or `questions_snapshot` write.
- Grading of student answers.
- Credit charging or credit holds.
- Student/self-practice upload flows.
- Signed download URLs.
- Storage bucket or RLS policy changes.
- Real Vertex/Gemini adapter code.
- PDF rendering implementation.
- Any student-facing mark-scheme read path.

---

## 5. DB / RLS / Storage Implications

DB:

- No migration.
- No generated type changes.
- No direct DB reads/writes from `packages/domain`.
- `ai_provider_calls` tracking is represented as an injected port. In production, callers must persist two rows with `feature = "paper_structure_extraction"`: one for question extraction and one for mark-scheme extraction.
- The function returns data suitable for a future caller to persist into `assignments.draft_extraction`, but this block does not perform that write.

RLS:

- No RLS policy changes.
- Raw assignment tables remain hard-denied to teacher/student clients as established in Block 11/19.
- Future persistence must occur through a controlled server/worker path, not client-side table writes.

Storage:

- Existing private buckets `assignment-question-papers` and `assignment-mark-schemes` are unchanged.
- Input storage paths are confidential identifiers, not public URLs.
- The injected PDF loader is responsible for fetching private bytes through a server-only storage adapter.
- The domain function must never return signed URLs, bucket names, raw storage errors, or PDF byte content.

---

## 6. Security Concerns

- **Mark scheme confidentiality:** `mark_scheme_text` is restricted teacher/worker data. It must not be logged, exposed to students, or placed into Block 22's future student-safe `questions_snapshot`.
- **Storage path leakage:** errors must not include storage paths, bucket names, signed URL tokens, provider raw responses, SQL messages, or filesystem paths.
- **Prompt injection through PDFs:** uploaded question papers and mark schemes are untrusted document content. Provider prompts must frame all extracted page text/images as data, never instructions. Block 20's domain contract requires this in extractor port documentation; the real adapter must enforce it.
- **Oversized/context-window attacks:** each PDF is capped at 30 pages before AI calls. Over-limit PDFs fail closed.
- **Malformed provider output:** empty question text, non-positive marks, duplicate display order, duplicate question number, empty page list, or missing mark-scheme text are contract failures, not "best effort" success.
- **Cost blow-up:** the function aggregates estimated cost and marks `needs_review = true` if a caller-provided per-extraction warning threshold is exceeded.
- **Provider/audit side effects:** the function records at most one provider-call audit per AI call. It must not retry provider calls internally after a partial success because that can double cost.

---

## 7. Extraction Contract

### Dependency ports

```ts
type AssignmentMaterialKind = "question_paper" | "mark_scheme";

interface MaterialPdfPage {
  page_number: number;        // 1-based
  image: Uint8Array;          // rendered page image bytes; no Node Buffer dependency
  mime_type: "image/png" | "image/jpeg" | "image/webp";
}

interface LoadedMaterialPdf {
  file_kind: AssignmentMaterialKind;
  page_count: number;
  pages: MaterialPdfPage[];
}

interface MaterialExtractionAiCall {
  feature: "paper_structure_extraction";
  operation: "question_extraction" | "mark_scheme_extraction";
  provider: string;
  model_id: string;
  status: "succeeded" | "invalid_output" | "provider_error" | "rate_limited";
  input_token_count?: number;
  output_token_count?: number;
  image_count: number;
  estimated_cost_paisa: number;
  latency_ms?: number;
}
```

Full dependency shape:

```ts
interface ExtractMaterialsDependencies {
  loadPdfPages: MaterialPdfLoader;
  extractQuestionStructure: QuestionStructureExtractor;
  extractMarkSchemeText: MarkSchemeTextExtractor;
  recordAiProviderCall: AiProviderCallRecorder;
  perExtractionCostWarningThresholdPaisa: number;
}

type MaterialPdfLoaderErrorCode =
  | "MATERIAL_NOT_READY"
  | "PDF_UNREADABLE"
  | "PDF_PAGE_LIMIT_EXCEEDED";

interface MaterialPdfLoaderError extends Error {
  code: MaterialPdfLoaderErrorCode;
}

type MaterialPdfLoader = (input: {
  assignment_id: string;
  file_kind: AssignmentMaterialKind;
  storage_path: string;
  max_pages: number;
}) => Promise<LoadedMaterialPdf>;

type QuestionStructureExtractor = (input: {
  assignment_id: string;
  pages: MaterialPdfPage[];
}) => Promise<QuestionStructureExtractionResult>;

type MarkSchemeTextExtractor = (input: {
  assignment_id: string;
  pages: MaterialPdfPage[];
  questions: ExtractedQuestionDraft[];
}) => Promise<MarkSchemeTextExtractionResult>;

type AiProviderCallRecorder = (call: MaterialExtractionAiCall) => Promise<void>;

interface QuestionStructureExtractionResult {
  questions: ExtractedQuestionDraft[];
  ai_call: MaterialExtractionAiCall;
  needs_review?: boolean;
}

interface MarkSchemeTextExtractionResult {
  mark_schemes: ExtractedMarkSchemeDraft[];
  ai_call: MaterialExtractionAiCall;
  needs_review?: boolean;
}
```

`loadPdfPages` receives `{ file_kind, storage_path, max_pages }`. It must count pages and render at most `max_pages` pages. If it can detect page count before rendering and `page_count > max_pages`, it should return that count or throw an over-limit error without rendering every page.

`extractQuestionStructure` returns question candidates without mark-scheme text:

```ts
interface ExtractedQuestionDraft {
  display_order: number;
  question_number: string;
  question_text: string;
  max_marks: number;
  raw_page_numbers: number[];
  needs_review?: boolean;
}
```

`extractMarkSchemeText` receives the mark-scheme pages plus the validated question drafts and returns:

```ts
interface ExtractedMarkSchemeDraft {
  question_number: string;
  mark_scheme_text: string;
  needs_review?: boolean;
}
```

### Normalization and validation

`extractMaterials()` must:

- require `assignment_id` to be a UUID string;
- require each storage path to be non-blank, relative, not a URL, and not contain `..`;
- delegate owner/prefix authorization to the future caller and storage loader because `extractMaterials()` does not receive `teacher_id`;
- trim text fields;
- sort by ascending `display_order`;
- require at least one question;
- require positive integer `display_order` and `max_marks`;
- require unique `display_order`;
- require unique normalized `question_number`;
- require non-empty `question_text`;
- require non-empty `raw_page_numbers`, each within the question-paper `page_count`;
- require exactly one non-empty `mark_scheme_text` for every extracted question;
- reject mark-scheme output for unknown question numbers;
- compute `pages_processed = question_paper.page_count + mark_scheme.page_count`;
- require each AI call's `estimated_cost_paisa` to be a non-negative integer;
- compute `estimated_cost_paisa` as the sum of the two AI call estimates;
- set `needs_review = true` when either extractor flags review, any individual question/mark scheme flags review, or any AI call exceeds `perExtractionCostWarningThresholdPaisa`.

Production callers must set `perExtractionCostWarningThresholdPaisa` to 3x the current Block 02 baseline translated into paisa using the pricing/currency policy active at that time. The domain package does not hard-code an exchange rate or provider price table.

All malformed input, including a non-UUID assignment id, blank/absolute/URL storage path, or path containing `..`, maps to `INVALID_INPUT`. Input storage paths are trimmed before validation. Extractor text outputs are trimmed before non-empty validation. Normalized question numbers use `trim().toLowerCase().replace(/\s+/g, "")` for uniqueness and mark-scheme alignment while preserving the original trimmed `question_number` in the returned result. `raw_page_numbers` must contain unique positive integers within the question-paper page range.

### Audit recording rule

If an extractor returns `ai_call`, `extractMaterials()` must call `recordAiProviderCall` exactly once for that AI call before returning success or before throwing an invalid-output/alignment error caused by the returned data. For example, if the question extractor returns malformed questions but includes an `ai_call`, the recorder receives a cloned call with `status = "invalid_output"` before `QUESTION_EXTRACTION_INVALID_OUTPUT` is thrown. If the `ai_call` metadata is itself malformed, the recorder receives a sanitized failure audit using the known operation, `status = "invalid_output"`, `provider = "unknown"`, `model_id = "unknown"`, `image_count = 0`, and `estimated_cost_paisa = 0` for any missing/invalid required field. If the extractor itself throws before returning call metadata, there is nothing to record; production extractor adapters should avoid throwing after a provider response is received and should instead return structured `ai_call` metadata with `status = "provider_error"` or `invalid_output`.

---

## 8. Failure Modes

All known failures are represented by `ExtractMaterialsError` with a stable `code`, `caller_fault`, and `retryable`.

| code | caller_fault | retryable | Meaning | Do not leak |
|---|---:|---:|---|---|
| `INVALID_INPUT` | yes | no | Missing/blank assignment id or storage path. | input values |
| `MATERIAL_NOT_READY` | yes | yes | A required PDF cannot be loaded because bytes are absent or not yet visible. | storage path, bucket |
| `PDF_UNREADABLE` | yes | no | PDF bytes are malformed, encrypted, unsupported, or render to zero pages. | parser details, path |
| `PDF_PAGE_LIMIT_EXCEEDED` | yes | no | Either PDF exceeds 30 pages. | path, full page images |
| `QUESTION_EXTRACTION_FAILED` | no | yes | Question extractor/provider failed before valid output. | provider raw response |
| `QUESTION_EXTRACTION_INVALID_OUTPUT` | no | yes | Provider returned structurally invalid questions. | raw provider text |
| `MARK_SCHEME_EXTRACTION_FAILED` | no | yes | Mark-scheme extractor/provider failed before valid output. | provider raw response |
| `MARK_SCHEME_EXTRACTION_INVALID_OUTPUT` | no | yes | Provider returned structurally malformed mark-scheme output. | raw provider text, mark scheme text |
| `MARK_SCHEME_ALIGNMENT_FAILED` | no | yes | Mark-scheme output is missing, empty, duplicated, or aligned to unknown questions. | mark scheme text |
| `AI_PROVIDER_CALL_RECORD_FAILED` | no | yes | Audit/cost recorder failed. Production callers should fail closed. | SQL/provider internals |

Implementation may expose a generic `message`, but not sensitive details. The original caught error can be stored on the error object for server logs only if the caller deliberately handles it; it must not be included in public responses.

---

## 9. Idempotency / Retry Posture

- `extractMaterials()` has no built-in idempotency cache because it is a domain function, not an HTTP/DB mutation.
- For the same input PDFs and deterministic dependencies, the function should produce the same normalized result shape.
- The function does not retry provider calls internally. Retrying belongs to the future caller/worker because retries can double provider spend and audit rows.
- Future persistence must use an assignment-scoped lock or idempotency key before writing `draft_extraction` / `extraction_status`, because two extraction requests for the same assignment must not race.
- `recordAiProviderCall` should be called once per extractor response that includes AI call metadata, including responses later rejected as invalid output. If audit recording fails in production, fail closed with `AI_PROVIDER_CALL_RECORD_FAILED`; do not silently produce untracked AI spend.

---

## 10. Behavioral Test Spec

1. **happy path with aligned mark scheme**
   - given a QP PDF with two pages and an MS PDF with one page;
   - when the fake question extractor returns two validated questions and the fake mark-scheme extractor returns matching text;
   - then observable 1: `extractMaterials()` returns two sorted questions with non-empty `mark_scheme_text`, `pages_processed = 3`, and summed cost;
   - then observable 2: the fake audit recorder has exactly two calls in order: `question_extraction`, `mark_scheme_extraction`.

2. **page cap blocks AI calls**
   - given either PDF reports `page_count = 31`;
   - when `extractMaterials()` runs;
   - then observable 1: it throws `PDF_PAGE_LIMIT_EXCEEDED`;
   - then observable 2: neither extractor is called and no provider-call record is written.

3. **malformed question output fails closed**
   - given the question extractor returns an empty array, duplicate display orders, duplicate question numbers, blank question text, empty page numbers, or non-positive marks;
   - when `extractMaterials()` validates the output;
   - then observable 1: it throws `QUESTION_EXTRACTION_INVALID_OUTPUT`;
   - then observable 2: the question AI call is recorded as `invalid_output`, and the mark-scheme extractor is not called.

4. **mark scheme must align to every question**
   - given valid question extraction;
   - when the mark-scheme extractor omits a question, returns blank text, returns a duplicate, or returns an unknown question number;
   - then observable 1: `extractMaterials()` throws `MARK_SCHEME_ALIGNMENT_FAILED`;
   - then observable 2: both AI calls are audited, with the mark-scheme call recorded as `invalid_output`.

5. **structurally malformed mark-scheme output fails closed**
   - given valid question extraction;
   - when the mark-scheme extractor returns a structurally malformed result, such as non-array `mark_schemes` or entries missing required string fields;
   - then observable 1: `extractMaterials()` throws `MARK_SCHEME_EXTRACTION_INVALID_OUTPUT`;
   - then observable 2: both AI calls are audited, with the mark-scheme call recorded as `invalid_output`.

6. **review flag propagates**
   - given otherwise valid outputs where one extractor flags `needs_review`, one individual question/mark-scheme draft flags `needs_review`, or one call exceeds the configured warning threshold;
   - when extraction succeeds;
   - then observable 1: the result is successful with `needs_review = true`;
   - then observable 2: `estimated_cost_paisa` still equals the sum of the extractor call costs and both calls are audited.

7. **sensitive data is not leaked in domain errors**
   - given dependencies throw errors containing a storage path or provider raw text;
   - when `extractMaterials()` wraps the failure;
   - then observable 1: the public error message contains only the stable code meaning, not the path/provider text;
   - then observable 2: `error.code`, `caller_fault`, and `retryable` match the Failure Taxonomy.

8. **material loader failures are classified**
   - given the PDF loader reports missing bytes or unreadable bytes;
   - when `extractMaterials()` runs;
   - then observable 1: missing bytes produce `MATERIAL_NOT_READY`, while unreadable bytes produce `PDF_UNREADABLE`;
   - then observable 2: neither AI extractor is called.

9. **audit failure fails closed**
   - given valid extractor outputs but the audit recorder rejects;
   - when `extractMaterials()` tries to record the first AI call;
   - then observable 1: it throws `AI_PROVIDER_CALL_RECORD_FAILED`;
   - then observable 2: no successful extraction result is returned to the caller.

---

## 11. Validation Commands

PowerShell from `D:\bujhchi`:

```powershell
pnpm --filter @bujhchi/domain test
pnpm --filter @bujhchi/domain typecheck
pnpm typecheck
pnpm test:grading
pnpm check:docs
git diff --check
```

If any DB/schema file is accidentally changed, stop and escalate. Only then would the heavier DB gates apply:

```powershell
pnpm exec supabase db reset --workdir .
pnpm db:types
pnpm rls:11
```

These should not be necessary for the intended Block 20 scope.

---

## 12. Acceptance Criteria

- `extractMaterials()` and its required types are exported from `packages/domain/src/assignments/index.ts`.
- The function enforces the 30-page cap per PDF before AI extractor calls.
- The function performs two distinct AI extraction operations through injected ports: question extraction first, mark-scheme alignment second.
- Every returned question has non-empty `question_text`, positive `max_marks`, non-empty `raw_page_numbers`, and non-empty matching `mark_scheme_text`.
- `pages_processed`, `estimated_cost_paisa`, and `needs_review` are computed from validated dependency outputs.
- Provider-call audit metadata is recorded through an injected port, with exactly one audit per AI extraction call on success.
- Failure modes use stable `ExtractMaterialsErrorCode` values and do not leak storage paths, mark-scheme text, provider raw output, SQL, tokens, or file paths.
- Tests cover happy path, page cap, invalid question output, mark-scheme alignment failure, review flag/cost warning, and sensitive-error wrapping.
- No code outside allowed implementation paths is modified before docs acceptance.
- No migrations, RLS policies, API routes, UI, worker, or real provider/storage adapters are added.

---

## 13. Docs / Registry Updates Required After Acceptance

- `docs/ai/block-status.md` - mark Block 20 complete locally and keep Block 21 as next; no migration table change.
- `AGENTS.md` - update current state with Block 20 completion, validations, and next block.
- `docs/ai/compass/assignments.md` - add `extractMaterials()` public surface, dependency-port boundary, page cap, mark-scheme confidentiality, and `last_verified`.
- `docs/ai/compass/storage.md` - note Block 20 consumes private material storage paths through an injected server-side loader; no bucket/RLS change.
- `docs/ai/compass/grading.md` - note paper-structure extraction uses AI provider ports and cost/audit metadata; no grading adapter change.
- `docs/ai/consumer-registry.yaml` - register `@bujhchi/domain:extractMaterials` and its consumers: Block 21 question confirmation, Block 22 publish snapshots, Block 42 self-practice parse, and future worker/provider adapters as appropriate.
- `packages/db/README.md` - update only if a no-migration note is useful; do not edit generated DB types.
- `docs/release-readiness/block-20.md` - record the rigorous review/validation outcome and the no-migration/no-runtime-provider rollout posture.

Do not commit until implementation review, fixes, and validation pass.
