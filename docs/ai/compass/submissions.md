# submissions

owner: Monir
lifecycle: rls_complete
blast_radius_unit: student work intake, locking, grading visibility, and evidence state
last_verified: 2026-06-02 @ block-31

## purpose

Owns submission lifecycle, answer upload state, reopen rules, deadline locking, and result-release visibility. Also owns the processing infrastructure (batch runs and worker jobs) that drives grading.

## schema_tables

Submissions and uploads — `supabase/migrations/004_submissions.sql`:

| Table | Purpose |
|-------|---------|
| `submissions` | One student's overall work for one delivery. Status machine: `not_started` → `in_progress` → `submitted` → `locked_for_processing` → `results_ready` (or `missed_not_submitted`). |
| `submission_answers` | Pre-created slot per question per submission. Status: `not_started`, `uploaded`, `blank`, `graded`, `input_unreadable`, `system_failure`. |
| `answer_uploads` | One logical handwritten answer (1–10 pages) for one question. `is_current` flag; partial UNIQUE on `(submission_answer_id) WHERE is_current = true`. |
| `answer_upload_images` | One image file inside one upload. `page_order`, `storage_path`, `sha256`. |
| `grade_results` | AI grading output — student/teacher-visible fields. `results_released_at` may only be set once the parent submission is `results_ready`. **Append-safe: results_released_at is immutable once set** (enforced by `enforce_grade_results_release_invariant` trigger). |
| `grade_results_internal` | 1:1 with `grade_results`. Holds `raw_model_output`, `confidence_score`, `prompt_version`, `model_id`. ON DELETE CASCADE from `grade_results`. Service-role only; no RLS for authenticated roles. |

Processing infrastructure — `supabase/migrations/005_processing.sql`:

| Table | Purpose |
|-------|---------|
| `batch_processing_runs` | One row per delivery (UNIQUE on `assignment_delivery_id`). Tracks `pending_count`, credit spend, status (`ready_to_evaluate`, `held_inactive_plan`, `held_insufficient_credits`, `processing`, `completed`, `failed_system_error`). All retries update this row in place. |
| `worker_jobs` | Ledger row for every job sent to PGMQ. Idempotency via UNIQUE on `idempotency_key`. Status: `pending` → `queued` → `running` → `succeeded` / `retry_wait` / `dead_letter`. |
| `ai_provider_calls` | Append-only observability log for every AI API call (grading, extraction, etc). Linked to `grade_results.ai_provider_call_id`. |
| `delivery_grading_snapshot` | 1:1 with `assignment_deliveries`. Holds mark scheme per question (`per_question jsonb`, `schema_version int`). Worker/service only; RLS will exclude students. |

Key constraints on submissions:
- `UNIQUE (student_id, assignment_delivery_id)` on `submissions`
- `UNIQUE (submission_id, assignment_question_id)` on `submission_answers`
- `locked_at IS NOT NULL` only when `status IN ('locked_for_processing', 'results_ready')`
- `status = 'missed_not_submitted'` must have `locked_at IS NULL`

## public_surface

- `packages/domain/src/submissions/index.ts` — no verified domain symbols yet (placeholder).
- `POST /api/v1/assignments/:id/deliver` — assignment publish surface that creates initial `not_started` submission and answer slots for active enrollments (Block 22).
- `POST /api/v1/uploads/initiate` + `POST /api/v1/uploads/:id/finalize` — student Bearer two-step direct-to-Storage answer upload (Block 25, deadline-gated by Block 26). Backed by `student_initiate_answer_upload` / `student_finalize_answer_upload` RPCs (migrations 021/022) and the private `answer-images` bucket. Server creates the rows and signs URLs; image bytes never pass through the server.
- `POST /api/v1/submissions/:id/submit` + `POST /api/v1/submissions/:id/reopen` — student Bearer submit/reopen (Block 26). Backed by `student_submit_submission` / `student_reopen_submission` RPCs (migration 022). `auto_close_overdue_deliveries()` (pg_cron, migration 022) closes overdue published deliveries, auto-submits/marks-missed, and enqueues `delivery_closed` to `delivery_events`.
- DB tables in `004_submissions.sql` and `005_processing.sql` are the current stable surface.
- Block 11 RLS exposes only coarse owner-scoped raw rows: students/active-plan teachers can read `submissions` and safe `answer_uploads` columns; mixed-sensitive answer slots, raw images, raw grade results, internals, jobs, AI call rows, and upload diagnostic columns stay admin/service only.

## allowed_dependencies

- `@bujhchi/types`
- `@bujhchi/shared`
- `assignments` and `classrooms` domain rules when delivery or enrollment state matters

## forbidden_dependencies

- `@bujhchi/db` from pure domain code
- `@bujhchi/integrations`
- storage SDK calls in domain logic

## key_files

- `supabase/migrations/004_submissions.sql`
- `supabase/migrations/005_processing.sql`
- `supabase/migrations/008_queue.sql` (`enqueue_grading_job()` function)
- `supabase/migrations/017_enrollment_backfill_rpc.sql`
- `supabase/migrations/020_assignment_deliver.sql`
- `supabase/migrations/021_answer_upload.sql`
- `supabase/migrations/023_processing_worker.sql`
- `apps/worker/src/enrollment-backfill/`
- `apps/worker/src/processing-worker/`
- `apps/worker/tests/enrollment-backfill.test.ts`
- `apps/worker/tests/processing-worker.test.ts`
- `apps/web/src/lib/assignments/deliver.ts`
- `apps/web/src/lib/uploads/initiate.ts`
- `apps/web/src/lib/uploads/finalize.ts`
- `apps/web/tests/uploads.test.ts`
- `apps/web/tests/assignments.test.ts`
- `packages/db/tests/smoke-09.mjs` (35 steps; proves all critical constraints)
- `packages/db/tests/rls-11.mjs`
- `packages/domain/src/submissions/index.ts`
- `design/11-database-schema.md` §5–6 Submissions, answers, grade results
- `design/07-state-machines-submission-and-payment.md`

## non_obvious_patterns

- **`grade_results_internal` has no authenticated RLS.** It is service-role-only. Even the teacher cannot read `raw_model_output` or `confidence_score` through the API.
- **Raw `grade_results` is admin-only in Block 11.** Students and teachers do not read the base table directly, even after release. Future result screens must use a sanitized read surface that excludes internal/provider evidence.
- **Owner columns are database-enforced.** Block 11 triggers reject submissions, answers, uploads, images, and grade results whose denormalized `teacher_id`, `batch_id`, `student_id`, or `max_marks` drift from their parent rows.
- **Answer image storage evidence is immutable.** `answer_upload_images.storage_path` and `sha256` cannot be changed after insert. Block 25 sets `storage_path` once at `initiate` (the planned per-page object key) and never updates it.
- **Block 26 submission state machine.** `finalize` bumps `not_started`→`in_progress` (a student with uploaded work). `submit` (open delivery) → `submitted`; `reopen` (open delivery, currently submitted) → `in_progress` + `reopen_count++`. `auto_close_overdue_deliveries()` closes overdue published deliveries: `in_progress`→`submitted` (`auto_submitted_at`), `not_started`→`missed_not_submitted`. So a student who uploaded but never hit submit is auto-submitted (not marked missed) — that's why finalize must set `in_progress`.
- **Block 26 upload deadline locking.** `submit`, `reopen`, `student_initiate_answer_upload`, `student_finalize_answer_upload`, and `auto_close_overdue_deliveries()` use `private.lock_assignment_delivery()` before mutating deadline-sensitive state. `initiate` is open-window-only (`published` and `deadline > now()`), so it cannot mint fresh signed upload URLs after close/deadline.
- **Block 26 finalize grace window.** A finalize within 60s after auto-close still lands if the upload was already initiated and the submission was `in_progress` at close (now `submitted` + `auto_submitted_at`); the upload is flagged `answer_uploads.late_arrival = true` and the submission stays `submitted`. Past 60s, or for a `missed_not_submitted` submission, finalize returns 409 `UPLOAD_WINDOW_CLOSED`. This prevents losing work uploaded at the boundary while the cron fires without allowing new post-close initiate calls.
- **Block 27 processing start is after the finalize grace.** ProcessingWorker and `start_batch_processing_run()` both refuse to mutate state while `assignment_deliveries.closed_at + 60 seconds > now()`. This preserves Block 26's late-finalize path before `submitted` rows are locked.
- **Blocks 29–31 are the "sanitized read surface" for results.** Because raw `grade_results`/`submission_answers`/`answer_upload_images` are admin-only under RLS, the teacher result screens read them **server-side via the service client with an explicit `teacher_id` (or `student_id`) ownership check** — never the caller's RLS client. Full Results (29) and Student Progress (31) read marks from `submission_answers` and weak tags from `grade_results.tags`, and deliberately never read `teacher_feedback`/mark scheme. The evidence viewer (31) is the teacher surface that *does* read `grade_results.teacher_feedback`. The evidence API `GET /api/v1/evidence/answer-images/:id` mints a 120s signed URL after verifying the caller is the owning teacher or uploading student.
- **Block 25 upload is server-mediated, direct-to-Storage.** Students have no INSERT on `answer_uploads`/`answer_upload_images`; the `student_initiate_answer_upload` RPC (security definer, called with the student JWT) creates the rows after an ownership/mutability check, and the API mints signed upload URLs with the service role. Bytes go device/test client→Storage; the bucket enforces the 2 MiB / JPEG-PNG cap. `initiate` supersedes the prior `is_current` upload so the single-current partial unique index holds (advisory lock serializes races).
- **Only the current upload can be finalized.** If a later `initiate` supersedes an upload, finalizing the old upload returns `FORBIDDEN`. Replacement initiate resets `submission_answers.status` to `not_started`; finalize of the new current upload sets it back to `uploaded`.
- **`answer_uploads` is column-limited for authenticated users.** Students/teachers can see owner/current/timestamp metadata, but not `outcome_type`, `outcome_message`, or `grading_error` through the raw table.
- **`results_released_at` is enforced by a DB trigger**, not just application discipline. Inserting or updating with a non-null `results_released_at` when the parent submission is not `results_ready` will raise an exception. Once set, it is immutable.
- **`batch_processing_runs` UNIQUE on `assignment_delivery_id` is a full unique**, not partial. Only one run ever per delivery. Retries (e.g., after `failed_system_error`) update the existing row in-place (`retry_count++`). A second insert for the same delivery will conflict.
- **`pending_count`** on `batch_processing_runs` is the atomic counter Block 28 decrements (`complete_grading_job`/`dead_letter_grading_job`). The decrement is gated on flipping the per-job `worker_jobs` ledger row terminal in the same transaction, so pgmq redelivery never double-counts. When it reaches 0, the winning worker (`WHERE pending_count > 0`) calls `private.release_processing_run` in the same transaction: submissions `locked_for_processing → results_ready` **first**, then `grade_results.results_released_at` (the 004 trigger requires that order). Block 28 owns this `locked_for_processing → results_ready` transition; a poisoned job dead-letters (records `system_failure`) but still decrements, so a run always completes.
- **Credit spend and PGMQ enqueue are one transaction** via `enqueue_grading_job()`. The function inserts the `worker_jobs` ledger row first (with idempotency key), then spends credits, then calls `pgmq.send()`. If any step fails, the entire transaction rolls back.
- **Block 27 start is one transaction.** `start_batch_processing_run()` holds the delivery lock, re-counts current uploaded answers, creates the run, syncs delivery status (`processing`/`held`/`completed`), locks all `submitted` submissions when processing is allowed, and calls `enqueue_grading_job()` once per current uploaded answer. Duplicate delivery events return the existing run and enqueue no duplicates.
- **`delivery_grading_snapshot.per_question`** must be a JSON array of `{question_number, mark_scheme_text}`. `schema_version = 1` is required. Block 28's grading worker reads this to build the `GradingContext`.
- **`input_unreadable` consumes a teacher credit; `system_failure` does not.** This affects credit reconciliation logic in Block 27/28.
- **Late-join backfill creates empty slots.** Block 18 inserts `submissions.status = 'not_started'` and `submission_answers.status = 'not_started'` for accepted students on already-published deliveries. Idempotent via `UNIQUE(student_id, assignment_delivery_id)` + `UNIQUE(submission_id, assignment_question_id)` + `ON CONFLICT DO NOTHING`.
- **`submission_answers.assignment_question_id` and `max_marks` come from `assignment_questions` during backfill.** The delivery `questions_snapshot` supplies only the `question_number` list (legacy array or Block 22 `{questions:[…]}` object).
- **Publish creates the initial empty slots.** Block 22 inserts one `submissions.status = 'not_started'` row for each publish-time `enrollments.status = 'active'` row in the target batch, then inserts one `submission_answers.status = 'not_started'` row per selected assignment question.
- **Answer slots are selected-question-only.** Block 22 excludes unselected `assignment_questions`, copies `submission_answers.max_marks` from each selected row, and validates per-submission answer counts before commit.
- **Publish does not create a processing run.** Block 22 only publishes the delivery and slots. Block 26 later closes overdue deliveries and enqueues `delivery_events`; Block 27 consumes those events and creates or holds processing runs after the 60s grace. Block 28 is still required to execute grading and release results.

## common_modification_recipes

- Read the deadline and release rules before changing submission status logic.
- Keep upload metadata and signed URL behavior out of pure domain code.
- Update the consumer registry when any stable submission-facing surface changes.

## what_breaks_if_wrong

Students can lose work, see unreleased results, or trigger inconsistent grading and release transitions.
