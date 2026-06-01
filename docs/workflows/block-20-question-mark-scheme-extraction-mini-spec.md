# Block 20 - Question + Mark Scheme Extraction From PDFs - Mini-Spec

owner: Monir
mode: Rigorous
depends_on: Block 06 (real grading/model research), Block 19 (assignment create + private PDF upload)
last_planned: 2026-06-01
status: correction draft

> Rigorous block contract pack. This revision corrects the OCR-only regression: OCR text can assist segmentation, but the authoritative per-question student context is a mini PDF cut from the original question-paper PDF. Block 20 must still not publish assignments, create deliveries, charge credits, grade answers, expose mark schemes to students, or create student submissions.

---

## 0. Boundary Decisions

### Decision A - `packages/domain` stays pure

`extractMaterials()` remains a pure domain orchestrator in `packages/domain/src/assignments/`. It imports no Supabase client, Storage SDK, provider SDK, PDF renderer, DB package, app code, or integration adapter. All side-effecting work is behind injected ports:

- `loadMaterialOcr` - server/worker adapter reads private PDFs, enforces the source PDF page count, and returns OCR markdown pages mapped back to original PDF pages.
- `segmentQuestionStructure` - segmentation adapter extracts question numbers, prompts, marks, source page numbers, and optional context page numbers from question-paper OCR.
- `segmentMarkSchemeText` - segmentation adapter aligns mark-scheme OCR to the validated question list.
- `cutQuestionContextPdf` - server/worker adapter batch-cuts all mini PDFs from the original question-paper PDF after validation succeeds.
- `recordAiProviderCall` - persistence adapter records provider/extraction audit metadata.

The domain function validates inputs and adapter outputs, orders operations, aggregates cost, and returns a teacher-reviewable extraction. It never reads/writes PDF bytes itself.

### Decision B - Mini PDFs, not OCR text, carry student context

OCR text is not enough. Diagrams, graphs, source-layout, tables, and multi-page stems must remain visible from the original paper. Therefore every returned question must include:

- `context_document` - a required mini PDF cut from the question paper only;
- `context_page_numbers` - original 1-based question-paper pages included in that mini PDF;
- `context_regions` - ordered source-page regions to clip into the mini PDF, including question, prelude, and source-context regions;
- `context_text` - optional OCR transcript for search/accessibility/review, not authoritative.

`question_text` is the assessable prompt as transcribed. It must not pretend to fully describe diagrams. A question with `context_text = null` is valid if `context_document` is valid.

### Decision C - Mark schemes are never cut into student-visible documents

`cutQuestionContextPdf` receives only the question-paper storage path. It must never receive the mark-scheme path, and every `QuestionContextDocument` must have `source_file_kind = "question_paper"`. Mark-scheme text remains teacher/worker data for confirmation and future grading snapshots. `ExtractedQuestion` represents a question-paper question with aligned mark-scheme text; mark-scheme entries are not separate questions and do not receive source documents.

### Decision D - Cutting happens after validation and alignment

The function validates question extraction and mark-scheme alignment before creating derived context PDFs. It calls the cutter once with the full batch; the cutter adapter must either return every requested document or clean up partial output and fail. The function does not retry provider calls or PDF cuts internally.

---

## 1. Problem Statement

Teachers upload one question paper PDF and one mark scheme PDF in Block 19. Block 20 must produce a teacher-reviewable draft extraction that pairs every question with:

- a stable display order;
- the question number shown on the paper;
- optional OCR transcript of nearby textual context;
- transcribed question text;
- maximum marks;
- source page numbers from the original question paper;
- a required mini PDF containing the original question-paper regions needed to answer that question;
- the matching mark-scheme text for teacher/worker use.

The output feeds Block 21 teacher confirmation and later Block 22/23 student question views. Students should be able to read the mini PDF beside the question. Students must never receive the mark-scheme PDF or mark-scheme text.

---

## 2. Public Surfaces

Stable domain surface:

```ts
export async function extractMaterials(
  input: ExtractMaterialsInput,
  deps: ExtractMaterialsDependencies,
): Promise<ExtractMaterialsResult>
```

Stable exported result shape:

```ts
export interface ExtractMaterialsInput {
  assignment_id: string;
  question_paper_storage_path: string;
  mark_scheme_storage_path: string;
}

export interface QuestionContextDocument {
  storage_path: string;
  source_file_kind: "question_paper";
  page_numbers: number[];
  regions: QuestionContextRegion[];
  page_count: number;
  mime_type: "application/pdf";
  byte_size?: number;
  sha256?: string;
}

export type QuestionContextRegionKind = "question" | "context_prelude" | "source_context";

export interface PdfClipBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface QuestionContextRegion {
  page_number: number;
  kind: QuestionContextRegionKind;
  clip?: PdfClipBox;
  label?: string;
}

export interface ExtractedQuestion {
  display_order: number;
  question_number: string;
  context_text: string | null;
  question_text: string;
  max_marks: number;
  raw_page_numbers: number[];
  context_page_numbers: number[];
  context_regions: QuestionContextRegion[];
  context_document: QuestionContextDocument;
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

Supporting exported types are allowed because callers need them to wire the domain port safely:

- `ExtractMaterialsDependencies`
- `MaterialOcrLoader`
- `QuestionStructureSegmenter`
- `MarkSchemeTextSegmenter`
- `QuestionContextPdfCutter`
- `AiProviderCallRecorder`
- `ExtractMaterialsError`
- `ExtractMaterialsErrorCode`
- constants: `MATERIAL_PDF_PAGE_LIMIT = 60`, `MATERIAL_EXTRACTION_SCHEMA_VERSION = 4`

No HTTP route, RPC, queue, migration, app UI, or student signed-URL surface is created in this block.

---

## 3. Allowed Paths

Implementation may create/edit only:

```text
packages/domain/src/assignments/index.ts
packages/domain/src/assignments/README.md
packages/domain/tests/extract-materials.test.ts
docs/workflows/block-20-question-mark-scheme-extraction-mini-spec.md
docs/release-readiness/block-20.md
docs/ai/consumer-registry.yaml
docs/ai/compass/assignments.md
docs/ai/compass/storage.md
docs/ai/compass/grading.md
docs/ai/block-status.md
AGENTS.md
packages/db/README.md
packages/integrations/package.json
packages/integrations/src/index.ts
packages/integrations/src/mistral/ocr.ts
packages/integrations/src/paper-processing/segment-questions-from-ocr.ts
packages/integrations/src/paper-processing/segment-mark-schemes-from-ocr.ts
packages/integrations/tests/segment-questions-from-ocr.test.ts
packages/integrations/vitest.config.ts
scripts/extract-materials-once.ts
scripts/extract-pdf-pages.py
scripts/render-pdf-pages.py
scripts/split-question-paper-pdfs.py
```

The experimental Mistral/OCR scripts and integration adapters are allowed only to keep local extraction experiments compiling against the corrected contract. Block 20's stable contract is the domain surface above. These files must remain experimental adapters to the domain ports, not the authoritative student context.

Out of scope unless this spec is explicitly amended:

- `apps/web/**`
- `apps/mobile/**`
- `apps/worker/**`
- DB migrations or generated DB types
- real storage bucket/RLS policy changes
- production signed-URL read APIs
- student/teacher UI implementation
- mark-scheme mini PDFs
- `reference/**`

---

## 4. Explicit Non-Goals

Do not build or pre-stage:

- Block 21 teacher confirmation UI or confirmation API.
- Block 22 publish/delivery/submission-slot creation.
- Any `assignment_questions` write.
- Any `assignments.draft_extraction` or `extraction_status` DB write.
- Any `delivery_grading_snapshot` or `questions_snapshot` write.
- Grading of student answers.
- Credit charging or credit holds.
- Student/self-practice upload flows.
- Signed download URL minting.
- Storage bucket or RLS policy changes.
- PDF rendering/cutting implementation inside `packages/domain`.
- Any student-facing mark-scheme read path.

---

## 5. DB / RLS / Storage Implications

DB:

- No migration.
- No generated type changes.
- No direct DB reads/writes from `packages/domain`.
- The function returns data suitable for future persistence into assignment draft extraction state; this block does not persist it.

RLS:

- No RLS policy changes.
- Raw assignment tables remain hard-denied to teacher/student clients.
- Future persistence and signed URLs must happen through controlled server/worker paths.

Storage:

- Existing private buckets `assignment-question-papers` and `assignment-mark-schemes` are unchanged.
- Derived question context PDFs are cut only from the question-paper PDF and should live under the existing question-paper material space, for example a deterministic `question-paper/derived/...pdf` key.
- `context_document.storage_path` is a relative object key, not a public URL and not a signed URL.
- The domain function validates descriptor shape but does not fetch bytes, cut PDFs, upload objects, or authorize access.

---

## 6. Security Concerns

- **Mark scheme confidentiality:** `mark_scheme_text` is restricted teacher/worker data. It must never be logged, returned to students, put in a student-safe snapshot, or used to cut a PDF.
- **Derived document scope:** `context_document` must always be cut from the question-paper PDF. A mark-scheme-derived document is a contract failure.
- **Storage path leakage:** errors must not include input paths, derived paths, bucket names, signed URL tokens, provider raw responses, SQL messages, or filesystem paths.
- **Prompt/document injection:** uploaded PDFs are untrusted content. Provider/segmenter prompts must treat OCR/page content as data, never instructions.
- **OCR incompleteness:** OCR transcript is non-authoritative. Diagrams and layout are preserved by `context_document`.
- **Oversized/context-window attacks:** each source PDF is capped at 60 pages before extraction/cutting. This keeps the English question paper + embedded Source Booklet case valid while still bounding provider cost.
- **Malformed provider/cutter output:** invalid question output, invalid mark-scheme alignment, or malformed mini-PDF descriptors fail closed.
- **Cost blow-up:** provider/extraction cost is aggregated from recorded AI/extraction calls. Deterministic PDF cutting is not provider spend.

---

## 7. Extraction Contract

### Dependency ports

```ts
type AssignmentMaterialKind = "question_paper" | "mark_scheme";

interface MaterialOcrPage {
  page_number: number;             // OCR page/document index, 1-based
  markdown: string;
  source_pdf_page_number: number;  // original source PDF page, 1-based
}

interface LoadedMaterialOcrDocument {
  file_kind: AssignmentMaterialKind;
  page_count: number;              // original source PDF page count
  pages: MaterialOcrPage[];
  ocr_ai_call: MaterialExtractionAiCall;
}

interface ExtractedQuestionDraft {
  display_order: number;
  question_number: string;
  context_text?: string;
  question_text: string;
  max_marks: number;
  raw_page_numbers: number[];       // original QP pages where the prompt appears
  context_page_numbers?: number[];  // original QP pages to cut; defaults to raw_page_numbers
  context_regions?: QuestionContextRegion[]; // ordered clipped regions; defaults to full-page question regions
  needs_review?: boolean;
}

interface ExtractedMarkSchemeDraft {
  question_number: string;
  mark_scheme_text: string;
  needs_review?: boolean;
}

interface DerivedContextPdfRequest {
  display_order: number;
  question_number: string;
  page_numbers: number[];
  regions: QuestionContextRegion[];
}

interface CutQuestionContextPdfsInput {
  assignment_id: string;
  source_storage_path: string;       // must be the question-paper path
  documents: DerivedContextPdfRequest[];
}

type QuestionContextPdfCutter = (
  input: CutQuestionContextPdfsInput,
) => Promise<QuestionContextDocument[]>;
```

`extractMaterials()` must:

- require `assignment_id` to be a UUID string;
- require storage paths and derived paths to be relative, non-URL, non-absolute, slash-separated, and not contain `..`;
- call the material loader for both PDFs, enforcing the 60-page cap against original source PDF page counts;
- require OCR pages to map to positive original `source_pdf_page_number` values within the source PDF page count;
- segment question structure from question-paper OCR;
- validate and sort question drafts by `display_order`;
- align non-empty mark-scheme text to every question;
- after alignment succeeds, call `cutQuestionContextPdf` exactly once with all question context document requests;
- pass only `question_paper_storage_path` to `cutQuestionContextPdf`;
- validate that the cutter returns exactly one `QuestionContextDocument` per request, in request order;
- return each question with `context_page_numbers`, `context_regions`, and `context_document`.

### Question page rules

- `raw_page_numbers` and `context_page_numbers` are original question-paper PDF pages, not OCR indexes.
- `raw_page_numbers` must be non-empty, unique, sorted, positive, and within question-paper `page_count`.
- `context_page_numbers` defaults to `raw_page_numbers` if omitted.
- `context_page_numbers` must be non-empty, unique, sorted, positive, and within question-paper `page_count`.
- `context_page_numbers` must include every `raw_page_numbers` entry.
- `context_regions` defaults to one full-page `"question"` region per `context_page_numbers` entry.
- `context_regions` must be non-empty, ordered, within question-paper `page_count`, and every region page must appear in `context_page_numbers`.
- `context_regions.kind = "source_context"` is allowed for embedded Source Booklet / passage regions when the question instructions require that context.
- Different questions may share/overlap context pages because a stem, passage, or source page can serve multiple questions.

### Context document validation

Every `context_document` must:

- be an object;
- have `source_file_kind = "question_paper"`;
- have `mime_type = "application/pdf"`;
- have safe relative `storage_path` under the question-paper material space, not a mark-scheme path;
- have `page_numbers` equal to the requested `context_page_numbers`;
- have `regions` equal to the requested `context_regions`;
- have `page_count` equal to `regions.length` because one source page may contribute multiple clipped output pages;
- have optional positive integer `byte_size` if provided;
- have optional lowercase hex SHA-256 string if provided.

### Audit and cost

Provider/extraction calls returned by OCR/segmentation ports are recorded through `recordAiProviderCall`. `cutQuestionContextPdf` is deterministic document processing and is not recorded as an AI provider call. `estimated_cost_paisa` excludes PDF cutting and equals the sum of recorded extraction call estimates. Future adapters should log non-sensitive cut metadata through normal server logs if operational tracing is needed.

---

## 8. Failure Modes

All known failures use `ExtractMaterialsError` with stable `code`, `caller_fault`, and `retryable`.

| code | caller_fault | retryable | Meaning | Do not leak |
|---|---:|---:|---|---|
| `INVALID_INPUT` | yes | no | Missing/blank/unsafe input or malformed dependencies. | input values |
| `MATERIAL_NOT_READY` | yes | yes | Required PDF bytes are absent/not visible yet. | storage path, bucket |
| `PDF_UNREADABLE` | yes | no | PDF/OCR loader output is malformed or unreadable. | parser details, path, OCR text |
| `PDF_PAGE_LIMIT_EXCEEDED` | yes | no | Either source PDF exceeds 60 pages. | path, page content |
| `QUESTION_EXTRACTION_FAILED` | no | yes | Question segmenter/provider failed before valid output. | provider raw response |
| `QUESTION_EXTRACTION_INVALID_OUTPUT` | no | yes | Question output is structurally invalid. | raw provider text |
| `MARK_SCHEME_EXTRACTION_FAILED` | no | yes | Mark-scheme segmenter/provider failed before valid output. | provider raw response |
| `MARK_SCHEME_EXTRACTION_INVALID_OUTPUT` | no | yes | Mark-scheme output is structurally malformed. | raw provider text, mark scheme text |
| `MARK_SCHEME_ALIGNMENT_FAILED` | no | yes | Mark scheme is missing, blank, duplicated, or aligned to unknown questions. | mark scheme text |
| `CONTEXT_PDF_CUT_FAILED` | no | yes | Mini-PDF cutter failed. | paths, PDF contents, filesystem/provider details |
| `CONTEXT_PDF_INVALID_OUTPUT` | no | yes | Mini-PDF descriptor is malformed or not QP-only. | paths, PDF contents |
| `AI_PROVIDER_CALL_RECORD_FAILED` | no | yes | Audit/cost recorder failed. | SQL/provider internals |

Error messages must be generic and safe to show. Sensitive details may exist only on the internal `cause` for server-side handling.

---

## 9. Idempotency / Retry Posture

- `extractMaterials()` has no built-in idempotency cache because it is a domain function, not an HTTP/DB mutation.
- For the same PDFs and deterministic dependencies, the normalized result should be deterministic.
- The function does not retry OCR, segmentation, audit recording, or mini-PDF cutting.
- The cutter adapter should use deterministic derived keys based on assignment/question/page set so caller-level retries overwrite/reuse the same object instead of creating duplicate artifacts.
- The cutter adapter must treat the batch as all-or-nothing: if any mini PDF cannot be created or validated, it must clean up partial outputs before rejecting.
- Future persistence must use an assignment-scoped lock or idempotency key before writing draft extraction state.
- If audit recording fails, fail closed with `AI_PROVIDER_CALL_RECORD_FAILED`.

---

## 10. Behavioral Test Spec

1. **happy path with mini PDFs**
   - given validated QP/MS OCR and aligned mark schemes;
   - when extraction succeeds;
   - then every returned question has `context_page_numbers`, `context_regions`, a QP-only `context_document`, non-empty mark-scheme text, summed cost, and provider audit calls.

2. **mini PDF cut is QP-only**
   - given a successful extraction with two questions;
   - when the fake cutter records requests;
   - then the single batch request uses the question-paper storage path, never the mark-scheme path, and the returned documents have `source_file_kind = "question_paper"`.

3. **context pages default and overlap**
   - given one question omits `context_page_numbers` and two questions share a stem page;
   - when extraction succeeds;
   - then omitted context defaults to raw pages/full-page regions, overlap is accepted, and each mini PDF includes its requested regions.

4. **page cap blocks work**
   - given either source PDF reports `page_count = 61`;
   - when extraction runs;
   - then it throws `PDF_PAGE_LIMIT_EXCEEDED` before segmentation, audit recording, or mini-PDF cutting.

5. **invalid question output fails closed before cutting**
   - given malformed question output;
   - when extraction runs;
   - then it throws `QUESTION_EXTRACTION_INVALID_OUTPUT`, records the invalid question call, does not call mark-scheme segmentation, and does not cut PDFs.

6. **mark scheme alignment fails before cutting**
   - given valid questions but missing/duplicated/unknown mark-scheme entries;
   - when extraction runs;
   - then it throws `MARK_SCHEME_ALIGNMENT_FAILED`, records the invalid mark-scheme call, and does not cut PDFs.

7. **cutter failure and invalid descriptor fail safely**
   - given valid extraction but a cutter throw or malformed descriptor;
   - when extraction reaches cutting;
   - then it throws `CONTEXT_PDF_CUT_FAILED` or `CONTEXT_PDF_INVALID_OUTPUT`, does not leak paths or content, and does not retry or issue a second batch cut.

8. **OCR text is not authoritative**
   - given a question with no `context_text` but a valid `context_document`;
   - when extraction succeeds;
   - then the result keeps `context_text = null` and remains valid.

9. **sensitive data is not leaked**
   - given dependencies throw errors containing paths, OCR text, or mark-scheme text;
   - when errors are wrapped;
   - then public messages contain only stable error meanings.

10. **audit failure fails closed**
   - given valid extraction output but audit recording rejects;
   - when extraction tries to record a provider call;
   - then it throws `AI_PROVIDER_CALL_RECORD_FAILED` and returns no result.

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

If a DB/schema file is changed accidentally, stop and escalate before running heavier DB gates.

---

## 12. Acceptance Criteria

- `extractMaterials()` and required types are exported from `packages/domain/src/assignments/index.ts`.
- Every returned question has a required `context_document` mini PDF descriptor cut from the question paper only.
- OCR text is treated as optional transcript, not the authoritative diagram/context carrier.
- The 60-page cap is enforced per source PDF before segmentation/cutting.
- The function validates question output, mark-scheme alignment, context page sets, and mini-PDF descriptors.
- The function never passes the mark-scheme path to `cutQuestionContextPdf`.
- The function records provider/extraction audit metadata as required and never records deterministic PDF cutting as provider spend.
- Failure modes use stable `ExtractMaterialsErrorCode` values and do not leak storage paths, mark schemes, OCR text, provider raw output, SQL, tokens, or file paths.
- Tests cover happy path, QP-only cutting, context defaults/overlap, page cap, invalid output before cutting, cutter failures, non-authoritative OCR text, sensitive-error wrapping, and audit failure.
- No migrations, RLS policies, API routes, app UI, worker, or student signed-URL paths are added.

---

## 13. Docs / Registry Updates Required After Acceptance

- `docs/ai/block-status.md` - keep Block 20 complete/corrected and Block 21 next.
- `AGENTS.md` - update current state with the corrected Block 20 contract.
- `docs/ai/compass/assignments.md` - document `context_document` as authoritative per-question QP mini PDF and `context_text` as optional transcript.
- `docs/ai/compass/storage.md` - document derived QP mini PDFs under the existing question-paper storage space; mark schemes are never cut.
- `docs/ai/compass/grading.md` - note extraction returns mark-scheme text only for worker/teacher grading paths.
- `docs/ai/consumer-registry.yaml` - update `@bujhchi/domain:extractMaterials` consumers/fields and keep OCR/integration adapters experimental if present.
- `docs/release-readiness/block-20.md` - record the correction and validation outcome.

Do not commit until implementation review, fixes, and validation pass.
