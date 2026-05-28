# storage

owner: Monir
lifecycle: planned
blast_radius_unit: signed URL access, upload ownership, and file cleanup safety
last_verified: 2026-05-28 @ block-09

## purpose

Owns upload intent rules, storage ownership decisions, signed URL eligibility, and future orphan-cleanup policy.

## schema_tables

No dedicated storage tables yet. Storage references exist in other modules' tables:

| Column | Table | Migration |
|--------|-------|-----------|
| `storage_path`, `sha256`, `mime_type`, `file_size_bytes` | `answer_upload_images` | `004_submissions.sql` |
| `qp_storage_path`, `ms_storage_path`, `qp_sha256`, `ms_sha256` | `assignments` | `003_assignments.sql` |

The storage module gets its first active block at **Block 25** (signed upload URLs for answer images) and **Block 19** (PDF upload for assignment materials). Storage bucket policies are configured in Supabase config; no separate migration needed.

## public_surface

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
- `design/11-database-schema.md` — `answer_upload_images`, `assignments` storage columns
- `design/12-rls-design.md` — locked decisions on signed URLs and storage policies

## non_obvious_patterns

- **Signed URLs authorize access by the DB row, not the raw Storage path.** The API endpoint verifies DB ownership (via `answer_upload_images.student_id` or `answer_uploads.teacher_id`) before calling the Supabase Storage signed URL function. An unauthorized party knowing the storage path cannot get a signed URL.
- **Pre-grading hash verification is mandatory** (Block 28, required before July 2026 launch). Before sending any file to the AI provider, the worker must: fetch bytes from Storage, compute SHA-256, compare against the stored hash. Mismatch = security event; do NOT proceed to grading.
- **Signed URL TTL is 2 minutes** (not the Supabase default 60 min). This limits the leak window if a URL is intercepted.
- **Storage metadata rows are durable state**; byte access is always a separate authorization problem. Never use JSONB paths on a parent row for signed URL authorization — use the dedicated `answer_upload_images` or `self_practice_answer_images` tables.
- **Orphan cleanup** (`cleanup_orphan_storage` worker job type exists in `worker_jobs`) is planned for a later block. The job type is registered in the `worker_jobs.job_type` CHECK constraint now.

## common_modification_recipes

- Keep ownership/path rules explicit before wiring any real storage adapter.
- Do not let stable storage-facing contracts depend on provider-specific path trivia.
- Update the consumer registry if a stable signed URL or upload surface changes.

## what_breaks_if_wrong

Sensitive files can leak, uploads can be attributed to the wrong owner, or cleanup jobs can delete live evidence.
