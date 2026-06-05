# packages/db

Supabase database ownership.

Owns:

- migrations;
- RLS tests;
- generated database types;
- seed fixtures;
- SQL/RPC documentation.

Must not own:

- provider SDK calls;
- React UI;
- product state rules that belong in domain modules.

## Local workflow

Repo-root pnpm commands:

- `pnpm db:start` — start local Supabase (Docker Desktop required)
- `pnpm migrate` — apply pending migrations against running local stack
- `pnpm db:types` — regenerate `src/types.ts` from current schema
- `pnpm db:status` — show local stack status
- `pnpm db:stop` — stop local Supabase
- `pnpm exec supabase db reset --workdir .` — wipe DB and re-apply every migration from scratch

## Current migrations

Live under `supabase/migrations/` at the repo root (NOT under `packages/db/supabase/`, which is intentionally empty).

| File | Block | Tables |
|------|-------|--------|
| `001_identity.sql` | 08 | `auth_user_roles`, `teachers`, `students`, `admin_users` |
| `002_classroom.sql` | 08 | `batches`, `enrollments` |
| `003_assignments.sql` | 08 | `assignments`, `assignment_questions`, `assignment_deliveries` |
| `004_submissions.sql` | 09 | `submissions`, `submission_answers`, `answer_uploads`, `answer_upload_images`, `grade_results`, `grade_results_internal` |
| `005_processing.sql` | 09 | `batch_processing_runs`, `worker_jobs`, `ai_provider_calls`, `delivery_grading_snapshot` |
| `006_payments.sql` | 09 | `purchase_orders`, `payment_attempts`, `teacher_plan_periods`, `credit_lots`, `credit_transactions`, `payment_webhook_events`, `fulfillments`, `payment_refunds` |
| `007_admin_and_notify.sql` | 09 | `notifications`, `admin_audit_logs`, `push_tokens`, `idempotency_keys` |
| `008_queue.sql` | 09 | pgmq + pg_cron extensions, 4 queues, `enqueue_grading_job()` |
| `009_rls_identity.sql` | 10 | RLS helpers, identity policies, profile-role consistency triggers |
| `010_rls_classroom.sql` | 10 | Classroom policies, enrollment response RPC |
| `011_rls_assignments.sql` | 11 | Assignment/delivery RLS helpers, raw-table admin-only policies, delivery immutability triggers |
| `012_rls_submissions_processing.sql` | 11 | Submission/upload/grade/processing RLS, owner-column triggers, service-only internals |
| `013_rls_payments_notify_admin.sql` | 11 | Billing, notification, push token, idempotency, and audit RLS |
| `014_signup_identity_rpc.sql` | 13 | Service-role-only `create_signup_identity()` RPC for atomic signup role/profile creation |
| `015_batch_join_code_rpc.sql` | 16 | `pgcrypto` extension, `generate_join_code()`, `teacher_rotate_batch_join_code()` RPC |
| `016_enrollment_join_respond_rpc.sql` | 17 | `student_join_batch_by_code()`, `teacher_respond_to_enrollment()` RPCs |
| `017_enrollment_backfill_rpc.sql` | 18 | `lock_assignment_delivery()`, `delete_queue_message()`, `backfill_enrollment_submissions()` RPCs |
| `018_assignment_create_material.sql` | 19 | Private buckets `assignment-question-papers` / `assignment-mark-schemes`; nullable assignment storage paths; `teacher_create_assignment()`, `teacher_record_assignment_material()` RPCs |
| `019_assignment_confirm_questions.sql` | 21 | `assignment_questions.question_text`, `question_context`; `teacher_confirm_assignment_questions()` RPC |
| `020_assignment_deliver.sql` | 22 | `teacher_deliver_assignment()` RPC; post-delivery `assignment_questions` insert/delete guard |
| `021_answer_upload.sql` | 25 | Private bucket `answer-images`; `student_initiate_answer_upload()`, `student_finalize_answer_upload()` RPCs |
| `022_submission_lifecycle.sql` | 26 | `answer_uploads.late_arrival`; submit/reopen RPCs; upload deadline locking; deadline auto-close cron/RPC |
| `023_processing_worker.sql` | 27 | Processing-worker RPCs: `start_batch_processing_run()` and `enqueue_processing_worker_dead_letter()`; `processing_worker_dead_letters` PGMQ queue |
| `024_grading_worker.sql` | 28 | Grading-worker RPCs: `load_grading_job_context()`, `complete_grading_job()`, `dead_letter_grading_job()`, `private.release_processing_run()`, `enqueue_run_completed_event()`, `enqueue_grading_job_dead_letter()`; `grading_jobs_dead_letters` PGMQ queue; `CREATE OR REPLACE start_batch_processing_run()` (zero-upload release forward-fix) |
| `025_webhook_fulfillment.sql` | 33 | No tables: `purchase_orders` paid-guard trigger; `fulfill_sslcommerz_webhook()` atomic fulfillment RPC (mark paid + attempt succeeded + fulfillment + plan period/credit lot + grant) |
| `026_credit_grant_spend.sql` | 34 | No tables: `grant_credit_lot()` + `spend_credits()` (atomic multi-lot spend, included-first) credit RPCs |
| `027_admin_refund_grant.sql` | 35 | No tables: `teacher_plan_periods.revoked_at`/`revoked_reason`; `admin_grant_credits()`, `admin_refund_order()` (clawback/revoke + audit), `private.admin_credit_balance()` RPCs |
| `028_teacher_feature_flags.sql` | 36 | `teacher_feature_flags` (per-teacher gate; `unique(teacher_id, flag_key)`; RLS service-only) for real-grading rollout |
| `029_admin_dashboard.sql` | 39 | No tables: service-only `security definer` admin-dashboard RPCs (feature-flag set, admin create, dead-letter list/dismiss/retry), each writing an `admin_audit_logs` row |
| `030_paper_packs.sql` | 41 | `paper_packs` (student paper-pack entitlement; student-own RLS read, service-only writes) + the deferred `fulfillments.paper_pack_id → paper_packs(id)` FK + a `student_paper_pack` branch in `fulfill_sslcommerz_webhook` (teacher branches byte-identical to 025) |
| `031_self_practice_sessions.sql` | 42 | `self_practice_sessions` (student-own RLS read, service-only writes) + service-only `self_practice_grading_snapshots` (mark schemes; no SELECT grant/policy) + private `self-practice-question-papers`/`self-practice-mark-schemes` buckets + `self_practice_setup` PGMQ queue + 6 RPCs (2 **service-role-only** creates taking `p_student_id`, record-material, start-setup, complete/fail setup). New SQLSTATEs `P3501`–`P3507` |

Block 20 adds no migration. Block 21 alters `assignment_questions` only (no new tables). Block 22 adds no tables; it publishes through an RPC and closes the post-delivery question replacement gap with a trigger. Block 25 adds no tables; it adds the private answer-image bucket and upload RPCs. Block 26 adds no tables; it adds `answer_uploads.late_arrival`, tightens upload deadline behavior, and adds submission lifecycle RPCs plus auto-close. Block 27 adds no public tables; it creates the `processing_worker_dead_letters` PGMQ queue and service-only processing RPCs. Block 28 adds no tables; it creates the `grading_jobs_dead_letters` PGMQ queue and service-only grading RPCs, and forward-fixes the Block 27 zero-upload run release. Blocks 33–35 (migrations 025–027) add **no tables** — they add the paid-guard trigger + service-only payment/credit/admin RPCs (fulfillment, grant/spend, admin refund/grant) over the migration-006 schema. Block 36 (migration 028) adds the single `teacher_feature_flags` table. Question + mark scheme extraction lives in `packages/domain/src/assignments/index.ts` as a pure `extractMaterials()` contract with injected PDF/AI/audit ports; the runtime credit primitives live in `packages/credits`, and the real-grader gating + cost instrumentation in `packages/grading` + `apps/worker`.

The full schema reference and per-table compass live at `docs/ai/block-status.md` and `docs/ai/compass/<module>.md`.

## Smoke tests

- `tests/smoke-08.mjs` — Block 08 (identity + classroom + assignment).
- `tests/smoke-09.mjs` — Block 09 (35 steps covering append-only guards, atomic enqueue, results-released invariant, etc).
- `tests/rls.mjs` — Block 10 identity/classroom RLS harness with real Supabase Auth JWT clients.
- `tests/rls-11.mjs` — Block 11 assignment/submission/payment/notification RLS harness with real Supabase Auth JWT clients.
- `tests/seeds.ts` — Block 12 seed helper smoke test.

Run with: `$env:SUPABASE_SERVICE_ROLE_KEY = (pnpm exec supabase status -o json | ConvertFrom-Json).SERVICE_ROLE_KEY; node packages/db/tests/smoke-09.mjs`

Run Block 10 RLS with:
`$status = pnpm exec supabase status -o json | ConvertFrom-Json; $env:SUPABASE_SERVICE_ROLE_KEY = $status.SERVICE_ROLE_KEY; $env:SUPABASE_ANON_KEY = $status.ANON_KEY; node packages/db/tests/rls.mjs`

Run Block 11 RLS with:
`$status = pnpm exec supabase status -o json | ConvertFrom-Json; $env:SUPABASE_SERVICE_ROLE_KEY = $status.SERVICE_ROLE_KEY; $env:SUPABASE_ANON_KEY = $status.ANON_KEY; node packages/db/tests/rls-11.mjs`

Run Block 12 seed smoke with:
`$status = pnpm exec supabase status -o json | ConvertFrom-Json; $env:SUPABASE_SERVICE_ROLE_KEY = $status.SERVICE_ROLE_KEY; $env:SUPABASE_ANON_KEY = $status.ANON_KEY; pnpm smoke:12`

Seed a local fixture chain with:
`$status = pnpm exec supabase status -o json | ConvertFrom-Json; $env:SUPABASE_SERVICE_ROLE_KEY = $status.SERVICE_ROLE_KEY; $env:SUPABASE_ANON_KEY = $status.ANON_KEY; pnpm db:seed`

## Notes

- `pnpm migrate` applies pending local migrations; it is not destructive. Use `db reset` for full re-apply.
- `pnpm db:types` includes the `auth` schema so code can reference `auth.users`.
- Identity and classroom RLS policies landed in Block 10. Assignment, submission, processing, payment, notification, push token, idempotency, and audit RLS policies landed in Block 11. Assignment-material storage buckets and upload signed URLs landed in Block 19; teacher-only material read URLs landed in Block 21.
- Block 12 seed helpers create auth/profile state separately from teacher entitlement state. Use `seedTeacherPlanPeriod(teacher.id)` when a teacher JWT needs active-plan RLS access to submissions, uploads, or included credit lots. Delivery seeds also create the matching worker-only `delivery_grading_snapshot`.
- Block 13 adds `create_signup_identity()` for web signup APIs. It is granted only to `service_role`; anonymous/authenticated clients must go through the API route handlers.
- Block 16 adds `private.generate_join_code()` and `public.teacher_rotate_batch_join_code()` for join-code rotation. Rotate is granted to `authenticated`; generation helper is internal to the rotate RPC and app-side create path.
- Block 17 adds `public.student_join_batch_by_code()` and `public.teacher_respond_to_enrollment()` for join/accept/reject with atomic `enrollment_events` enqueue on accept.
- Block 18 adds `private.lock_assignment_delivery()`, `public.delete_queue_message()`, and `public.backfill_enrollment_submissions()` for late-join submission slot backfill consumed by `apps/worker`.
- Block 22 adds `public.teacher_deliver_assignment()` for atomic publish: it creates one published delivery, one grading snapshot, `not_started` submissions for active enrollments, and selected-question answer slots. It uses a publish-time assignment/batch advisory lock before the delivery id exists; `private.lock_assignment_delivery()` remains the post-publish per-delivery lock for backfill/close workflows.
- Block 25 adds `public.student_initiate_answer_upload()` and `public.student_finalize_answer_upload()` plus the private `answer-images` bucket. Initiate creates/supersedes DB rows and returns paths to sign; finalize only accepts the owned current upload and marks the parent answer `uploaded`.
- Block 26 adds `public.student_submit_submission()`, `public.student_reopen_submission()`, and `public.auto_close_overdue_deliveries()`. It also replaces upload RPC behavior so initiate is open-window-only, submit/reopen/finalize/auto-close use `private.lock_assignment_delivery()`, and finalize has a 60-second post-auto-close grace for already-initiated uploads.
- Block 27 adds `public.start_batch_processing_run()` and `public.enqueue_processing_worker_dead_letter()`. Processing start is service-role-only, idempotent on `assignment_delivery_id`, enforces the Block 26 60-second late-finalize grace, locks `submitted` submissions when processing starts, creates held/completed/processing runs, and uses `enqueue_grading_job()` to write `worker_jobs` plus `pgmq:grading_jobs` messages without executing grading.
- Block 28 adds `public.load_grading_job_context()`, `public.complete_grading_job()`, `public.dead_letter_grading_job()`, `private.release_processing_run()`, `public.enqueue_run_completed_event()`, and `public.enqueue_grading_job_dead_letter()` (all service-role-only). `complete_grading_job` writes `grade_results` + `grade_results_internal` (graded/blank/input_unreadable; system_failure records the answer only), decrements `batch_processing_runs.pending_count` gated on flipping the `worker_jobs` ledger row terminal, and releases the run when last via `release_processing_run` (submissions→`results_ready` before `grade_results.results_released_at`, per the 004 invariant) plus a `RunCompletedEvent` on `notification_events`. `dead_letter_grading_job` advances + releases so a poisoned job never strands a run. Block 28 also `CREATE OR REPLACE`s `start_batch_processing_run()` so the zero-upload `completed` branch releases its submissions and emits the event. New SQLSTATEs `P2801`–`P2804`. No new RLS: raw `grade_results` stays admin-only and `grade_results_internal` stays service-role-only.
