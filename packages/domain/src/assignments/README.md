# assignments

Assignment setup, publishing rules, delivery state, question snapshots, deadlines, and material extraction contracts.

## Block 20 surface

`extractMaterials()` is a pure domain orchestrator for question-paper + mark-scheme extraction. It does not import Supabase, Storage, DB types, provider SDKs, or UI code.

Callers inject:

- a PDF loader that reads private storage bytes and renders page images;
- a question extractor AI port;
- a mark-scheme extractor AI port;
- an AI provider-call recorder for cost/audit rows.

The function enforces the 30-page cap per PDF, validates model output, aligns mark-scheme text to every extracted question, records one audit call per AI extraction call, and returns a teacher-reviewable `ExtractMaterialsResult`.
