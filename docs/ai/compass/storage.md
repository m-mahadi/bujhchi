# storage

owner: Monir
lifecycle: active
blast_radius_unit: signed URL access, upload ownership, and file cleanup safety
last_verified: 2026-06-02 @ block-25

## purpose

Owns upload intent rules, storage ownership decisions, signed URL eligibility, and future orphan-cleanup policy.

## schema_tables

No dedicated storage tables. Storage references exist in other modules' tables:

| Column | Table | Migration |
|--------|-------|-----------|
| `storage_path`, `sha256`, `mime_type`, `file_size_bytes` | `answer_upload_images` | `004_submissions.sql` |
| `qp_storage_path`, `ms_storage_path`, `qp_sha256`, `ms_sha256` | `assignments` | `003_assignments.sql` (paths nullable from `018_assignment_create_material.sql`) |

**Block 19 buckets** (private, no anon/authenticated object policies):

| Bucket | Purpose | MIME | Size limit |
|--------|---------|------|------------|
| `assignment-question-papers` | Teacher question-paper PDFs | `application/pdf` only | 20 MiB |
| `assignment-mark-schemes` | Teacher mark-scheme PDFs | `application/pdf` only | 20 MiB |

Path convention (object key, bucket implied by kind):

```text
teachers/{teacher_id}/assignments/{assignment_id}/question-paper/{file_id}.pdf
teachers/{teacher_id}/assignments/{assignment_id}/mark-scheme/{file_id}.pdf
```

**Block 25 bucket** (private, no anon/authenticated read policy):

| Bucket | Purpose | MIME | Size limit |
|--------|---------|------|------------|
| `answer-images` | Student handwritten answer image uploads | `image/jpeg`, `image/png` | 2 MiB |

Answer-image object keys are created by `student_initiate_answer_upload`:

```text
students/{student_id}/answers/{submission_answer_id}/{answer_upload_id}/{page_order}
```

Storage bucket configuration for answer images lives in migration `021_answer_upload.sql`. Assignment-material buckets remain migration `018`.

**Block 42 buckets** (private, no anon/authenticated object policies — signed URLs only):

| Bucket | Purpose | MIME | Size limit |
|--------|---------|------|------------|
| `self-practice-question-papers` | Student-uploaded self-practice question paper PDFs | `application/pdf` only | 20 MiB |
| `self-practice-mark-schemes` | Student-uploaded self-practice mark scheme PDFs | `application/pdf` only | 20 MiB |

Self-practice material object keys are server-derived and prefix-checked by `student_record_self_practice_material`:

```text
students/{student_id}/self-practice/{session_id}/{question-paper|mark-scheme}/{uuid}.pdf
```

Derived per-question context for self-practice does NOT cut mini PDFs (a student owns the whole paper): each extracted question references the original QP object with page pointers. Bucket configuration lives in migration `031_self_practice_sessions.sql`.

## public_surface

- `POST /api/v1/assignments/:id/upload-material` — mints signed upload URL via service role after RPC records path (Block 19).
- `GET /api/v1/assignments/:id/material-read-urls` — mints 120s signed **download** URLs for QP + MS after active-plan and teacher-ownership checks (Block 21). Teacher review UI should refresh before expiry.
- `POST /api/v1/uploads/initiate` — creates answer upload/image rows and mints per-page signed upload URLs for the private `answer-images` bucket (Block 25).
- `POST /api/v1/uploads/:id/finalize` — marks the owned current answer upload complete; it does not create read URLs (Block 25).
- Private buckets `assignment-question-papers`, `assignment-mark-schemes` (Block 19).
- Private bucket `answer-images` (Block 25).
- `POST /api/v1/self-practice/sessions/:id/upload-material` — mints a signed upload URL for the private self-practice buckets after `student_record_self_practice_material` records the path (Block 42).
- Private buckets `self-practice-question-papers`, `self-practice-mark-schemes` (Block 42).
- `packages/domain/src/assignments/index.ts` — `extractMaterials()` consumes QP/MS storage paths through injected server-side OCR/loader ports and receives per-question mini-PDF descriptors from an injected QP-only cutter (Block 20). The domain function never fetches Storage bytes directly.
- `packages/domain/src/storage/index.ts` — no verified domain symbols yet (placeholder).
- `packages/integrations/src/storage/` — storage provider adapter (not yet implemented).

## allowed_dependencies

- `@bujhchi/types`
- `@bujhchi/shared`

## forbidden_dependencies

- `@bujhchi/db` from pure domain code
- storage SDK clients in pure domain code
- app UI-only helpers

## key_files

- `packages/domain/src/storage/index.ts`
- `packages/integrations/src/storage/` (adapter, planned)
- `supabase/migrations/018_assignment_create_material.sql`
- `supabase/migrations/021_answer_upload.sql`
- `apps/web/src/lib/assignments/storage.ts`
- `apps/web/src/lib/uploads/storage.ts`
- `design/11-database-schema.md` — `answer_upload_images`, `assignments` storage columns
- `design/12-rls-design.md` — signed URL rules, path conventions, storage policies

## non_obvious_patterns

- **Signed URLs authorize access by the DB row, not the raw Storage path.** The API endpoint verifies DB ownership (via `answer_upload_images.student_id` or `answer_uploads.teacher_id`) before calling the Supabase Storage signed URL function. An unauthorized party knowing the storage path cannot get a signed URL.
- **Pre-grading hash verification is mandatory** (Block 28, required before July 2026 launch). Before sending any file to the AI provider, the worker must: fetch bytes from Storage, compute SHA-256, compare against the stored hash. Mismatch = security event; do NOT proceed to grading.
- **Signed download URL TTL is 2 minutes** for sensitive read surfaces (student answer evidence, mark schemes, admin evidence) — not the Supabase default 60 min. Block 19 assignment-material **upload** URLs use the SDK default upload-token TTL; do not shorten them to the download TTL class.
- **Storage metadata rows are durable state**; byte access is always a separate authorization problem. Never use JSONB paths on a parent row for signed URL authorization — use the dedicated `answer_upload_images` or `self_practice_answer_images` tables.
- **Block 20 extraction is path-in, context-document-out.** `extractMaterials()` validates that input and derived paths are relative and non-URL, but ownership/prefix authorization, byte fetching, OCR, and PDF cutting stay with future server-side adapters. Per-question `context_document` PDFs are clipped from ordered `context_regions` in the question-paper PDF, including required embedded source-context regions, and should live under the existing question-paper material space (for example `question-paper/derived/...pdf`). Mark-scheme PDFs must never be cut into student-visible derived documents.
- **Orphan cleanup** (`cleanup_orphan_storage` worker job type exists in `worker_jobs`) is planned for a later block. The job type is registered in the `worker_jobs.job_type` CHECK constraint now.

## common_modification_recipes

- Keep ownership/path rules explicit before wiring any real storage adapter.
- Do not let stable storage-facing contracts depend on provider-specific path trivia.
- Update the consumer registry if a stable signed URL or upload surface changes.

## what_breaks_if_wrong

Sensitive files can leak, uploads can be attributed to the wrong owner, or cleanup jobs can delete live evidence.
