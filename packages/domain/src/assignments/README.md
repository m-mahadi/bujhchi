# assignments

Assignment setup, publishing rules, delivery state, question snapshots, deadlines, and material extraction contracts.

## Block 20 surface

`extractMaterials()` is a pure domain orchestrator for question-paper + mark-scheme extraction. It does not import Supabase, Storage, DB types, provider SDKs, or UI code.

Callers inject:

- an OCR loader that reads private storage bytes and returns OCR markdown pages mapped to original PDF page numbers plus an `ocr` audit call;
- a question segmenter that splits OCR markdown into assessable items (local code first);
- a mark-scheme segmenter that aligns rubric slices to extracted questions;
- a question-context PDF cutter that batch-creates one QP-only mini PDF per extracted question;
- an AI provider-call recorder for cost/audit rows.

Each extracted question carries:

- `context_document` — the authoritative mini PDF cut from the original question paper;
- `context_page_numbers` — original question-paper pages included in that mini PDF;
- `context_regions` — ordered source-page regions to clip, including question, prelude, and source-context regions;
- `context_text` — optional OCR transcript for search/review, not the source of truth;
- `question_text` — the assessable prompt only.

The function enforces the 60-page cap per source PDF, validates segmented output, aligns mark-scheme text to every extracted question, batch-cuts QP-only context PDFs after validation, records OCR + segmentation audit calls, and returns a teacher-reviewable `ExtractMaterialsResult`.

Production routing: OCR may help segmentation, but the student-facing context is the mini PDF. Mark-scheme PDFs are never cut into student-visible artifacts.
