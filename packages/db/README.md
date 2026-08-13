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

Migration `034_live_assignment_grading.sql` adds **no tables** — it creates the `live_grading_jobs` PGMQ queue plus service-only RPCs (`enqueue_live_grading_job`, `load_live_grading_context`, `complete_live_grading`, and `private.spend_credits_with_reason`) so assignment answers are graded immediately on upload (1 credit per graded outcome) while the deadline batch run remains the safety net for leftovers. New SQLSTATEs `P3701`–`P3703`. Migration `035_live_grading_no_regrade.sql` replaces the enqueue/complete pair to cap each question at ONE successful (billed) grade — re-scans after a `graded` outcome are refused server-side; blank/unreadable/system-failure scans stay freely retryable.

Question-bank migrations `036-039` add the reusable bank tables + teacher usage ledger, aggregate RPCs, original-question PDF support, and the frozen-delivery snapshot update that carries source `has_diagram` metadata + `question_pdf_path` into student-safe `assignment_deliveries.questions_snapshot`. Migration `046` aligns picker aggregates with question-PDF eligibility; migration `047` tightens that invariant to complete printable original QP+MS pairs. Renderers use path presence, not `has_diagram`, as PDF availability.

Later migrations added after the original table:

| File | Block | Tables |
|------|-------|--------|
| `032_self_practice_grading.sql` | 43 | `self_practice_answers`, `self_practice_answer_uploads`, `self_practice_answer_images`, `self_practice_grade_results`, `self_practice_grade_results_internal` |
| `033_self_practice_result_shares.sql` | 44 | `self_practice_result_shares` |
| `036_question_bank.sql` | post-build-order sprint | `question_bank_topics`, `question_bank_questions`, `teacher_question_usage` |
| `037_question_bank_aggregates.sql` | post-build-order sprint | No tables: aggregate RPCs for board/subject and topic counts over the question bank |
| `038_question_bank_diagram_pdfs.sql` | post-build-order sprint | No tables: question-bank diagram PDF storage-path backfill/supporting functions |
| `039_question_bank_delivery_snapshot.sql` | post-build-order sprint | No tables: `CREATE OR REPLACE teacher_deliver_assignment()` so delivered `questions_snapshot` freezes `has_diagram` + `question_pdf_path` from `assignment_questions.question_context` |
| `042_assignment_confirm_paper_mismatch_guard.sql` | QP↔MS guard | No tables: drops the 2-arg `teacher_confirm_assignment_questions()` and re-creates it as `(uuid, jsonb, boolean default false)` — refuses confirm when `draft_extraction.match_assessment.status = 'needs_review'` unless `p_acknowledge_paper_mismatch` is true (closes the direct-RPC bypass of the web guard) |
| `043_provider_neutral_fulfillment.sql` | payments provider seam | No tables: widens payment provider CHECK constraints, adds service-only `fulfill_verified_payment(provider, ...)`, and keeps `fulfill_sslcommerz_webhook(...)` as a delegating compatibility wrapper |
| `044_delivery_lifecycle.sql` | delivery lifecycle polish | No tables: adds `assignment_deliveries.cancelled_at`, adds `cancelled` to the delivery status CHECK, tightens `student_can_read_delivery`, and adds teacher RPCs `teacher_cancel_assignment_delivery()` / `teacher_update_delivery_deadline()` |
| `045_delivery_restore_duplicate.sql` | delivery lifecycle polish | No tables: adds teacher RPCs `teacher_restore_assignment_delivery()` and `teacher_duplicate_assignment()` for restoring cancelled deliveries and copying non-archived assignments/questions without copying deliveries/submissions |
| `046_question_bank_pdf_counts.sql` | question-bank PDF eligibility | No tables: subject/topic aggregate RPCs now count only active questions with an original PDF and non-empty mark scheme, matching the teacher browse query |
| `047_question_bank_printable_pairs.sql` | printable QP+MS eligibility | No tables: aggregate RPCs count only active questions with both original PDF paths and non-empty mark-scheme text |
| `20260714073608_harden_rpc_execute_privileges.sql` | unassisted-beta security | No tables: queue primitives become service-role-only, question-bank aggregates require authentication, and future public functions no longer inherit `PUBLIC` execute |
| `20260714075957_lock_function_search_paths.sql` | unassisted-beta security | No tables: pins the remaining five utility/trigger functions to an empty search path |
| `20260714080213_self_practice_release_gate.sql` | controlled beta release | `platform_settings` singleton (service-only) plus audited service-only `admin_set_self_practice_enabled()` RPC; defaults self-practice closed |
| `20260714170000_harden_enrollment_worker_rpc_privileges.sql` | unassisted-beta security | No tables: enrollment queue acknowledgement/backfill RPCs become service-role-only; future `postgres` public functions do not inherit client execution |
| `20260714193000_fast_question_bank_browse.sql` | question-bank browse performance | No tables: service-only `question_bank_browse()` returns compact unseen-first card/search metadata without transporting whole-paper OCR or mark schemes |
| `20260714223000_positive_mark_scheme_rubrics.sql` | manual grading correctness | No tables: atomically wraps question confirmation to seed positive Cambridge/Edexcel mark-code criteria from zero; safely backfills untouched generic negative rubrics |
| `20260714224000_backfill_missing_mark_scheme_rubrics.sql` | legacy manual-grading compatibility | No tables: parses numeric mark layouts and seeds only confirmed questions with no rubric rows; preserves existing and applied teacher rubrics |
| `048_teacher_rubrics.sql` | Gradescope P0.1 | `assignment_question_rubric_items`, `submission_answer_rubric_marks`; rubric config columns, `assignments.grading_mode` default `ai`, and confirm-time M/A/B/fallback rubric seeding |
| `049_live_grading_mode_gate.sql` | Gradescope P0.2 | No tables: `enqueue_live_grading_job()` enqueues only `grading_mode='ai'`; manual/assist modes return without automatic grading |
| `050_manual_rubric_grading.sql` | Gradescope P0.3 | No tables: service-only atomic manual rubric grading/item CRUD RPCs with retroactive recomputation |
| `051_manual_grading_comments.sql` | Gradescope P0.4 | Adds `submission_answers.teacher_comment` and a service-only ownership/plan-checked comment RPC |
| `052_manual_grade_publish.sql` | Gradescope P0.6 | Adds delivery publication time and the atomic service-only manual/assist result release RPC |
| `053_ai_assist_suggestions.sql` | Gradescope P1.1 | Private assist suggestions, exact-answer groups, separate queue, worker completion, and teacher confirm/group RPCs |
| `054_regrade_requests.sql` | Gradescope P1.2 | Released-answer regrade requests with scoped RLS and atomic teacher adjust/respond/close RPC |
| `055_answer_annotations.sql` | Gradescope P1.3 | Per-answer JSON pen/text overlay with service-only owning-teacher persistence |
| `056_scan_batches_and_regions.sql` | Gradescope P1.4 | Private class-scan PDFs, roster-matched student splits, and normalized template regions |
| `057_mcq_bubble_grading.sql` | Gradescope P2.2 | Private A–E answer keys, scored responses, and deterministic teacher grading RPCs |
| `058_online_assignments.sql` | Gradescope P2.3 | Online assignment/question modes and shared deterministic-MCQ/manual-free-response transactions |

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
- Migration 044 adds delivery lifecycle RPCs for teachers: cancel a still-published delivery or move its deadline while still published. It uses `private.lock_assignment_delivery()` and SQLSTATEs `P0501`–`P0503`; cancelled deliveries are hidden from student reads and remain inert for auto-close/processing.
- Migration 045 extends the lifecycle family with restore + duplicate: `teacher_restore_assignment_delivery()` reopens only cancelled deliveries and requires a replacement future deadline for overdue cancellations; `teacher_duplicate_assignment()` creates a new assignment plus copied question rows and never copies deliveries/submissions. New SQLSTATEs `P0504`–`P0506`.
