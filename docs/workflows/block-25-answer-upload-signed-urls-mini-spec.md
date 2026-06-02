# Block 25 — Answer Upload to Storage (signed URLs) — Contract Pack

owner: Monir
mode: Hybrid Standard+Rigorous (storage bucket + RLS + ownership chain → rigorous; single api surface → standard)
depends_on: Block 11 (submission/answer RLS + owner-column triggers), Block 24 (CapturedAnswer)
last_planned: 2026-06-02
status: contract (drives Codex blinded tests + Opus implementation)

> Two-step, direct-to-Storage upload. The server never holds image bytes: it verifies ownership,
> creates the DB rows, and hands back Supabase signed upload URLs the device/test client PUTs to directly.
> This block does NOT submit, grade, expose read URLs, or gate on deadlines (those are Blocks 26/28/31).

---

## 1. Storage

New **private** bucket `answer-images` (migration `021`):
- `file_size_limit = 2097152` (2 MiB per object — hard size cap enforced by Storage).
- `allowed_mime_types = ['image/jpeg','image/png']`.
- No public access and no authenticated SELECT policy → an unauthenticated/anon GET on any object path returns 403.
- Per-page object key: `students/{student_id}/answers/{submission_answer_id}/{answer_upload_id}/{page_order}`.

## 2. Endpoints

### POST /api/v1/uploads/initiate
- **Auth:** Bearer **student** session. No/invalid token → 401 `UNAUTHORIZED`. Authenticated non-student (teacher/admin) → 403 `FORBIDDEN`.
- **Header:** `Idempotency-Key` required (same semantics as Blocks 16–22).
- **Body:** `{ submission_answer_id: string(uuid), page_count: integer }`.
  - `page_count` must be an integer in `1..10`. Anything else (incl. `1000`, `0`, non-integer) → 400 `VALIDATION_FAILED` with **no** rows or signed URLs created.
- **Ownership:** the `submission_answer` must belong to the caller via `submission_answers → submissions.student_id == auth student`. Not owned or non-existent → 403 `FORBIDDEN`, no rows created.
- **Effect (atomic RPC `public.student_initiate_answer_upload(p_submission_answer_id uuid, p_page_count int)`):**
  - Marks any existing `answer_uploads` row for that `submission_answer` with `is_current = true` to `is_current = false` (supersede). Only one current upload per answer (existing partial unique index).
  - Inserts one `answer_uploads` row (`is_current = true`) with owner columns copied from the answer.
  - Inserts `page_count` `answer_upload_images` rows: `page_order` 1..page_count, `storage_path` = the per-page key above, owner columns copied from the answer. (`file_size_bytes` left NULL — real size is enforced by the bucket at upload time.)
  - Returns one row per page: `(answer_upload_id, answer_upload_image_id, page_order, storage_path)`.
- **Then (service role):** create a signed upload URL for each `storage_path` in `answer-images` using `createSignedUploadUrl`. The installed Supabase JS API exposes no per-call TTL override for signed upload URLs, so this block uses the SDK-managed upload-token lifetime; keep the bucket private and revisit custom hard-2-minute upload TTL before launch if still required. If signing fails → 500 `STORAGE_UPLOAD_URL_FAILED`.
- **200 response:**
  ```ts
  { answer_upload_id: string,
    upload_urls: { page_index: number; signed_upload_url: string; answer_upload_image_id: string }[] }
  ```
  `upload_urls.length === page_count`, ordered by `page_index` 0..n-1 (page_index = page_order - 1).

### POST /api/v1/uploads/:id/finalize
- `:id` = `answer_upload_id`. **Body:** `{ answer_upload_id: string(uuid), pages_uploaded: integer }`; body `answer_upload_id` must equal path `:id` else 400 `VALIDATION_FAILED`.
- **Auth:** Bearer **student**; `Idempotency-Key` required.
- `pages_uploaded` must be an integer `≥ 1` and `≤` the number of images created for that upload, else 400 `VALIDATION_FAILED`.
- **Ownership:** the `answer_upload` must belong to the caller (`answer_uploads.student_id == auth student`). Not owned/non-existent → 403 `FORBIDDEN`. A different student → 403.
- **Effect (atomic RPC `public.student_finalize_answer_upload(p_answer_upload_id uuid, p_pages_uploaded int)`):** accepts only the owned current upload, sets `answer_uploads.uploaded_at` once, and sets the parent `submission_answers.status = 'uploaded'`. Idempotent for the current upload — finalizing again returns the same success. If a later initiate superseded the upload, finalizing the old upload returns 403.
- **200 response:** `{ answer_upload_id: string, status: 'uploaded' }`.

## 3. Error codes (all responses use the standard `{ error: { code, message, request_id } }` body)

| Code | HTTP | When |
|---|---|---|
| `UNAUTHORIZED` | 401 | missing/invalid Bearer |
| `FORBIDDEN` | 403 | caller not a student, OR does not own the target answer/upload (incl. non-existent) |
| `VALIDATION_FAILED` | 400 | bad body, `page_count` out of `1..10`, `pages_uploaded` out of range, path/body id mismatch |
| `IDEMPOTENCY_KEY_REQUIRED` | 400 | missing/invalid `Idempotency-Key` |
| `IDEMPOTENCY_KEY_REUSED` | 422 | same key, different body |
| `IDEMPOTENCY_IN_PROGRESS` | 409 | concurrent same-key request |
| `STORAGE_UPLOAD_URL_FAILED` | 500 | signed URL creation failed |
| `RATE_LIMIT_EXCEEDED` | 429 | per-IP limit |
| `INTERNAL_ERROR` | 500 | unexpected |

## 4. Done-when (observable behaviors the test suite must cover)

1. Owner `initiate` with `page_count: 2` → 200; `answer_upload_id` present; `upload_urls` length 2 with `page_index` 0 and 1, each with a non-empty `signed_upload_url` and an `answer_upload_image_id`. Service-role check: one `answer_uploads` (is_current) + two `answer_upload_images` rows exist for the answer.
2. A **different** student calling `finalize` on the first student's `answer_upload` → 403; teacher → 403; unauthenticated → 401. Cross-student `initiate` on another student's `submission_answer` → 403.
3. Unauthenticated GET on a created object's storage path (read `storage_path` via service role) → 403 (private bucket).
4. `initiate` with `page_count: 1000` → 400; assert **no** `answer_uploads` row was created for that answer.
5. PUT a >2 MB buffer to a returned signed upload URL → rejected at the Storage layer (bucket `file_size_limit`); a small JPEG/PNG succeeds.
6. Owner `finalize` → 200 `{ status: 'uploaded' }`; `submission_answers.status == 'uploaded'`; `answer_uploads.uploaded_at` set.
7. `initiate` without `Idempotency-Key` → 400 `IDEMPOTENCY_KEY_REQUIRED`. Same key + identical body replays the same 200; same key + different body → 422.
8. Re-`initiate` for the same `submission_answer` supersedes the prior upload (prior `is_current` flips to false; exactly one current remains), resets the answer status to `not_started`, and prevents the old upload from being finalized.

## 5. Out of scope (do NOT build here)

Submit/reopen (26), grading (27/28), signed **read** URLs / evidence viewer (31), deadline gating, notifications, credit spend.

## 6. Files (implementation)

- `supabase/migrations/021_answer_upload.sql` — `answer-images` bucket + `student_initiate_answer_upload` + `student_finalize_answer_upload` RPCs.
- `packages/contracts/src/uploads.ts` — request parsers + response types; exported from index.
- `apps/web/src/lib/uploads/*` — handlers + rpc wrappers.
- `apps/web/src/app/api/v1/uploads/initiate/route.ts`, `apps/web/src/app/api/v1/uploads/[id]/finalize/route.ts`.
- Tests: `apps/web/tests/uploads.test.ts` (authored by Codex, blinded from the implementer).
