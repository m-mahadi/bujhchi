# Bujhchi — Block Status

Single-source view of all 44 build blocks.
**Update this file and `AGENTS.md` current-state after every accepted block.**

## Legend

| Symbol | Meaning |
|--------|---------|
| ✅ | Committed to git |
| 🏁 | Validated and complete; not yet committed |
| ➡️ | Next block to build |
| ⬜ | Not started |
| 🔚 | Deferred to absolute end (post-beta) |

## Current position: Blocks 01–40 committed (`27a70e3 upto block 40 done`); Blocks 41 (paper pack purchase) and 42 (self-practice session + PDF upload + parse) validated (🏁, not committed); Block 43 (self-practice capture + grading) is next — Stage 4 (student self-practice) underway

Cursor handoff for Blocks 14-18: `docs/workflows/cursor-handoff-blocks-14-18.md`. Blocks 01–34 are committed (Block 33 in `3106abe block 33`, Block 34 in `32ab9f3 commit 34`); Blocks 35 (admin refund/grant + teacher billing), 36 (real-grader gating + AI cost instrumentation), 37 (prompt registry + CI eval gate), and 38 (push tokens + result-ready/held notifications) are validated but **not yet committed** (in the working tree); Block 39 (admin support dashboard, web) is next. Blocks 32–36 were built against provider-adapter interfaces + hermetic primitives (the **live** SSLCOMMERZ subscription and the real Vertex/Gemini `grade()` call are still deferred — see payment strategy below and the Block 36 contract).

## Payment strategy (load-bearing decision)

Status correction (2026-06-04): Blocks 01-39 are committed (Block 39 in
`82cf0be block 39 done`); Block 40 is validated but not committed; Block 41 is next. The
older paragraph above that names Block 39 as "next" is stale.

**The LIVE SSLCOMMERZ subscription is deferred until after beta proves product-market fit**, but the payment *plumbing* is being built now behind a provider-adapter seam. During beta, all teacher credits are still granted manually by admin via Block 35's `POST /api/v1/admin/credit-grants`. The schema supports this path (`payment_attempts.provider = 'admin_manual'`, `credit_lots.origin = 'admin_granted'`).

Updated stance (2026-06-03):

- **Block 32** (Purchase order + SSLCOMMERZ checkout init) — **BUILT** (🏁 validated-uncommitted). Order creation + checkout-session init run against a `SslcommerzGateway` interface in `packages/integrations/src/payments/`. A deterministic **fake** backs all tests; the **real** adapter (`sslcommerz.ts`) is coded but env-gated (`SSLCZ_STORE_ID`/`SSLCZ_STORE_PASSWD`) and unexercised until a subscription exists. `getSslcommerzGateway()` auto-selects the fake whenever credentials are absent (CI/dev/beta).
- **Block 33** (SSLCOMMERZ webhook + fulfillment) — **BUILT** (🏁 validated-uncommitted). `POST /api/v1/webhooks/sslcommerz` verifies the IPN MD5 `verify_sign` (pure crypto — no subscription), then runs `public.fulfill_sslcommerz_webhook` (migration 025): one atomic transaction marks the order paid, the attempt succeeded, inserts a `fulfillments` row, and grants the benefit (plan period + included lot, or top-up lot) with a `credit_transactions` grant. Order-level idempotency via `fulfillments.purchase_order_id UNIQUE`; amount + attempt↔order anti-tamper checks. Migration 025 also adds the deferred `purchase_orders.status → 'paid'` service-role-only guard trigger. Validated against hermetic primitives (10 webhook tests); the **live** IPN POST + `validationserverAPI` callback remain deferred with the subscription.
- **Block 34** (credit lot grant + spend / real `creditChecker`) — **BUILT** (🏁 validated-uncommitted). `packages/credits` ships `grantCredits`, `spendCredits` (multi-lot atomic, included-first then earliest-expiring), and `realCreditChecker`, over migration 026 RPCs (`grant_credit_lot`, `spend_credits`). `realCreditChecker` is dropped into the processing worker's default (Block 27 seam) so new runs hold/allow on real plan+credit state. **Scope note:** real *deduction* during grading (a non-zero per-answer cost wired into `start_batch_processing_run`) is deliberately deferred — turning it on would flip credit-less committed Block 27/28 tests to held; `spendCredits` is built + tested, ready for that adoption. Built with **blinded tests** (implementer never saw the 15 behavioral tests; one real bug — `FOR UPDATE`+aggregate — was caught via pass/fail relay and fixed).
- **Block 35** (admin refund/grant + teacher top-up UI) — **BUILT** (🏁 validated-uncommitted). `POST /api/v1/admin/credit-grants` (admin grant, beta's **primary** credit path) + `POST /api/v1/admin/refunds` (clawback/revoke + audit) behind a stateless HMAC **step-up** token (`X-Step-Up-Token`, 5-min, password re-auth via `POST /api/v1/admin/step-up`); migration 027 RPCs. Teacher `/teacher/billing` shows balance + plan with a beta "contact us" CTA (**no** live checkout). Two balances: spendable (Block 34 checker) vs admin accounting (`admin_credit_balance`, may go negative). Live SSLCOMMERZ refund call + Expo top-up + iOS Apple-IAP gating deferred. Blinded tests (11).
- **Block 36** (real-grader gating + AI cost instrumentation) — **BUILT** (🏁 validated-uncommitted). `teacher_feature_flags` + `isRealGradingEnabledFor` + kill switch select real vs `fakeGrade` per job; `instrumentGrader` writes `ai_provider_calls` + a >2× cost alert. The real Vertex/Gemini `grade()` call stays env-gated/unexercised. See the Block 36 contract.
- **Block 41** (paper pack purchase) — already AUG-15 scope; reuses Block 32's endpoints.

During beta, the teacher CTA for "Buy credits" must NOT link to a live SSLCOMMERZ page (no subscription wired). Show a "Beta — contact us" message; manual grant happens via admin dashboard or direct RPC.

When the live subscription is finally wired in: set the `SSLCZ_*` env vars (no code change needed beyond that), then run the sandbox concurrency test against the real endpoint. The append-only ledgers (`credit_transactions`, `payment_refunds`) and webhook idempotency (`payment_webhook_events.UNIQUE(provider, idempotency_key)`) catch most issues, but real money paths need real load testing.

---

## Stage −1 — AI Grading Prototype (Blocks 01–06)

| # | Name | Mode | Status | Key output |
|---|------|------|--------|-----------|
| 01 | Core shared types | 🟢 | ✅ | `packages/types/src/` — `GradeResult`, `GradingContext`, `Grader`, `CreditChecker`, events |
| 02 | AI model + first grading call | 🟢 | ✅ | `scripts/grade-once.ts`, `docs/decisions/grading-model.md` |
| 03 | Image capture spike (phone) | 🟢 | ✅ | `apps/mobile/src/scanner/`, `docs/decisions/image-capture.md`, debug APK in `artifacts/block-03/` |
| 04 | Grading prompt v1 + buildGradingPrompt | 🟢 | ✅ | `packages/grading/src/prompt.ts` |
| 05 | Eval dataset (21 scan cases) | 🟢 | ✅ | `packages/grading/evals/dataset/` (21 handwritten scan cases + mark schemes). Machine-readable gold marks were added in Block 37 as `evals/gold/block-06-gold-v1.json` (independent Opus grading, Monir-approved) |
| 06 | Eval runner + grade() adapter | 🟢 | ✅ | `packages/grading/src/index.ts` (`grade()`), `packages/grading/evals/run-scan-eval.ts`, reports in `packages/grading/evals/reports/` |

---

## Stage 0 — Foundation (Blocks 07–12)

| # | Name | Mode | Status | Key output |
|---|------|------|--------|-----------|
| 07 | Monorepo + Supabase local + typegen | 🟢 | ✅ | `pnpm-workspace.yaml`, `supabase/config.toml`, `packages/db/scripts/`, `docs/ai/compass/` (10 module compasses), `docs/ai/consumer-registry.yaml` |
| 08 | Migrations part 1 (identity + classroom + assignment) | 🟡 | ✅ | `supabase/migrations/001_identity.sql` – `003_assignments.sql`, `packages/db/tests/smoke-08.mjs` |
| 09 | Migrations part 2 (submission + grading + payment + notify + queue) | 🟡 | ✅ | `supabase/migrations/004_submissions.sql` – `008_queue.sql`, `packages/db/tests/smoke-09.mjs` (35 steps) |
| 10 | RLS harness + identity/classroom policies | 🔴 | ✅ | `supabase/migrations/009_rls_identity.sql`, `010_rls_classroom.sql`, `packages/db/tests/rls.mjs` |
| 11 | RLS assignment/submission/payment policies | 🔴 | ✅ | `supabase/migrations/011_rls_assignments.sql` – `013_rls_payments_notify_admin.sql`, `packages/db/tests/rls-11.mjs` |
| 12 | Seed fixtures + fakeGrade + fakeCreditChecker | 🟢 | ✅ | `packages/db/seeds/`, `packages/db/tests/seeds.ts`, `packages/grading/src/fake.ts`, `packages/grading/src/fake-credit.ts` |

---

## Stage 1 — Classroom Loop (Blocks 13–31)

| # | Name | Mode | Status | Key output |
|---|------|------|--------|-----------|
| 13 | Teacher + student signup APIs | 🔴 | ✅ | `POST /api/v1/auth/teacher/signup`, `POST /api/v1/auth/student/signup`, `POST /api/v1/auth/password-reset` |
| 14 | Login + session (web) | 🟢 | ✅ | `/login`, `/teacher/home`, `/student/home`, `@supabase/ssr` session, `apps/web/tests/auth-login.test.ts` |
| 15 | Login + session (Expo) | 🟢 | ✅ | Expo login, SecureStore session, `getAccessToken()`, dev-only scanner gate |
| 16 | Batch create + join code | 🟡 | ✅ | `POST /api/v1/batches`, `POST /api/v1/batches/:id/regenerate-join-code`, `015_batch_join_code_rpc.sql`, `apps/web/tests/batches.test.ts` |
| 17 | Student join + teacher accept/reject + enrollment events | 🟡 | ✅ | `POST /api/v1/enrollments/join`, `:id/accept`, `:id/reject`, `016_enrollment_join_respond_rpc.sql`, `apps/web/tests/enrollments.test.ts` |
| 18 | Enrollment backfill worker | 🟡 | ✅ | `apps/worker` enrollment backfill run-once, `017_enrollment_backfill_rpc.sql`, `apps/worker/tests/enrollment-backfill.test.ts` |
| 19 | Assignment create + PDF upload | 🟡 | ✅ | `POST /api/v1/assignments`, `POST /api/v1/assignments/:id/upload-material`, `018_assignment_create_material.sql`, `apps/web/tests/assignments.test.ts` |
| 20 | Question + mark scheme extraction from PDFs | 🔴 | ✅ | `extractMaterials()` pure domain contract + tests; per-question QP-only mini PDF context documents |
| 21 | Teacher confirms questions (web) | 🟢 | ✅ | `019_assignment_confirm_questions.sql`, review UI `/teacher/assignments/:id/review`, confirm + question-review + material-read-urls APIs |
| 22 | Publish delivery + create submission slots | 🔴 | ✅ | `020_assignment_deliver.sql`, `POST /api/v1/assignments/:id/deliver`, creates `delivery_grading_snapshot` + slots |
| 23 | Student dashboard + question view (mobile) | 🟢→🟡 | ✅ | Sanitized `GET /api/v1/student/deliveries[/:id]`, Expo `StudentDashboardScreen` + `QuestionViewScreen`; escalated to Standard (added student read API) |
| 24 | Answer image capture (mobile) | 🟢 | ✅ | `AnswerCaptureScreen` (1-4 pages via Block 03 `DocumentScannerPort`, review/reorder/delete, 2 MB/page cap), `CapturedAnswer` in-memory; reached from Block 23 upload button |
| 25 | Answer upload to storage (signed URLs) | 🟡→🔴 | ✅ | `POST /api/v1/uploads/initiate` + `/:id/finalize`, migration `021` (`answer-images` bucket + initiate/finalize RPCs); current-upload finalize only |
| 26 | Submit + reopen + deadline auto-submit worker | 🟡→🔴 | ✅ | `POST /api/v1/submissions/:id/{submit,reopen}`, migration `022` (submit/reopen RPCs, shared delivery locks, deadline-gated upload initiate, `auto_close_overdue_deliveries` pg_cron, finalize 60s grace + `late_arrival` + in_progress bump, `delivery_events` enqueue); hybrid Standard+Rigorous — Codex authored blinded tests + Kimi review; committed in `9a2f893 block 26 done` |
| 27 | Processing worker (with adapters) | 🔴 | ✅ | `apps/worker` ProcessingWorker run-once, migration `023` (`start_batch_processing_run`, dead-letter queue), idempotent runs/holds + grading job enqueue; no grading execution. Committed `3905faa block 27` |
| 28 | Grading dispatch worker + release-when-done | 🔴 | ✅ | `apps/worker` `grading-worker/` run-once (injected `Grader`+`imageFetcher`), migration `024` (`load_grading_job_context`, `complete_grading_job`, `dead_letter_grading_job`, `release_processing_run`, `enqueue_run_completed_event`, `grading_jobs_dead_letters`); writes `grade_results` + `grade_results_internal`, atomic last-job release, `RunCompletedEvent` to `notification_events`; forward-fixed Block 27 zero-upload release. Committed in the Block 28 commit |
| 29 | Full Results screen (web) | 🟢 | ✅ | Teacher page `/teacher/deliveries/[id]/results`: per-student-per-question marks grid. Loader `lib/teacher/full-results.ts` (service client + `teacher_id` ownership → `forbidden()`/403); reads `submission_answers` (never `grade_results`/`rubric_notes`). `app/forbidden.tsx` + `experimental.authInterrupts`. Committed `383e549` |
| 30 | Class Diagnosis generation + screen | 🟡 | 🏁 | Pure `domain.grading.generateClassDiagnosis()`; `notification-worker` consumes `RunCompletedEvent` from `notification_events`, persists `assignment_deliveries.class_diagnosis_snapshot` (idempotent, no migration); web screen `/teacher/deliveries/[id]/diagnosis` reads stored snapshot only. `ClassDiagnosis` in `packages/types`. Not committed |
| 31 | Student Progress + answer evidence viewer | 🟡 | 🏁 | `GET /api/v1/evidence/answer-images/:id` (120s signed URL; teacher-owner or uploading-student → else 403/404); Student Progress page `/teacher/students/[id]/batches/[id]`; evidence viewer `/teacher/answers/[id]/evidence` (images + teacher_feedback); Full Results cells link to it. No migration. Not committed |

---

## Stage 2 — Payments and Credits (Blocks 32–35)

| # | Name | Mode | Status | Key output |
|---|------|------|--------|-----------|
| 32 | Purchase order + SSLCOMMERZ checkout init | 🔴 | 🏁 | `POST /api/v1/payments/orders`, `POST /api/v1/payments/orders/:id/checkout-sessions`; price-book v1; `SslcommerzGateway` adapter + fake (live provider env-gated) |
| 33 | Webhook receiver + fulfillment | 🔴 | 🏁 | `POST /api/v1/webhooks/sslcommerz` (IPN signature verify); migration 025 (`fulfill_sslcommerz_webhook` atomic fulfillment + paid-guard trigger); inline plan-period/credit-lot grant + `credit_transactions`; order-level idempotency |
| 34 | Credit lot grant + spend (real creditChecker) | 🔴 | 🏁 | `packages/credits` — `grantCredits()`, `spendCredits()` (multi-lot atomic), `realCreditChecker`; migration 026 (`grant_credit_lot`, `spend_credits`); `realCreditChecker` wired into the worker default. Deduction-during-grading deferred |
| 35 | Teacher top-up UI + admin refund/grant | 🔴 | 🏁 | Admin step-up (HMAC) + `POST /api/v1/admin/credit-grants` + `POST /api/v1/admin/refunds` (clawback/revoke + atomic audit; migration 027); light teacher `/teacher/billing` (beta CTA). Expo top-up + live checkout deferred |

---

## Stage 3 — Real Grading + Launch (Blocks 36–40)

| # | Name | Mode | Status | Key output |
|---|------|------|--------|-----------|
| 36 | Wire real grader + AI cost instrumentation | 🔴 | 🏁 | `teacher_feature_flags` (migration 028) + `isRealGradingEnabledFor` + kill switch; `instrumentGrader` writes `ai_provider_calls` + cost alert (>2× baseline); per-job real/fake selection wired into the grading worker (additive optional deps, committed path unchanged). Real `grade()` env-gated/unexercised |
| 37 | Prompt registry + CI eval gate | 🔴 | 🏁 | `packages/grading/src/prompts/` registry (`getPrompt`/`ACTIVE_PROMPT_VERSION`/fingerprint), `grade()` resolves prompt from registry; `evals/score.ts` + `evals/gate.ts`; offline `pnpm eval:gate` (≥0.80, recomputes, fingerprint+version+model+coverage guards) over committed `evals/gate/<v>.json` vs Opus-graded `evals/gold/block-06-gold-v1.json`; `pnpm eval` (live) regenerates. Worker `GRADING_PROMPT_VERSION` realigned to `ACTIVE_PROMPT_VERSION` |
| 38 | Push tokens + result-ready/held notifications | 🟢 | 🏁 | `POST /api/v1/push/register` (upserts `push_tokens`); notification worker extended to push teacher (`batch_results_ready`) + students (`assignment_feedback_ready`) on run-completed and teacher (`batch_held`) on run-held; processing worker emits `run_held` to `notification_events`; sanitized payloads (type+IDs only); `PushSender` port + fake (real Expo adapter env-gated); per-recipient idempotency via `notifications` existence. No migration |
| 39 | Admin support dashboard (web) | 🟢→🟡 | 🏁 | `/admin` (cookie-gated, non-admin→403) — teacher/student lookup, fulfillments-needing-attention, audit log; grant/refund (Block 35) + new `POST /api/v1/admin/{users,feature-flags}` + dead-letter list/dismiss/retry (Bearer+step-up+idempotency); migration 029 RPCs; `scripts/bootstrap-admin.ts`. Run as Standard per Monir |
| 40 | Launch readiness (load + backup + rate limits) | 🟢 | 🏁 | `docs/runbooks/launch-readiness.md` (July-23 gate checklist w/ evidence) + `backup-restore-drill.md` + `credential-rotation.md` runbooks; `scripts/load/run.mjs` (`pnpm load:test`) join-spike/upload-burst/signed-url driver. Research block: verifies signed-URL rate limits + server-side upload size limits in code; offline `pnpm eval:gate` re-run green (18/21); staging-only gates (load test, backup/restore drill, live webhook replay) marked PENDING-STAGING with ready procedures |

---

## Stage 4 — Student Self-Practice (Blocks 41–44)

| # | Name | Mode | Status | Key output |
|---|------|------|--------|-----------|
| 41 | Paper pack purchase + fulfillment | 🔴 | 🏁 | `030_paper_packs.sql` (`paper_packs` table + RLS + `fulfillments.paper_pack_id` FK + `student_paper_pack` branch in `fulfill_sslcommerz_webhook`). Order create + checkout made **role-aware** (student↔`paper_pack_3/5/10`, teacher↔plan/topup; cross-role 403); student price book (Tk 399/599/999, 30-day expiry); idempotent fulfillment creates one `paper_packs` row per paid order. Full Rigorous ritual (Opus contract → Codex/Kimi spec audit → GLM hidden tests → blind impl → Kimi contract+safety review); 191/191 apps-web tests green. Contract: `docs/workflows/block-41-paper-pack-contract.md` |
| 42 | Self-practice session + PDF upload + parse | 🟡 | 🏁 | `031_self_practice_sessions.sql` (`self_practice_sessions` + service-only `self_practice_grading_snapshots`; RLS student-own/admin SELECT, no client writes; 6 RPCs; private QP/MS buckets; `self_practice_setup` pgmq queue). Endpoints `POST /sessions` (trial atomic / paid validate-link), `POST /sessions/:id/upload-material` (signed URL, mirrors Block 19), `POST /sessions/:id/start-setup` (enqueue), `GET /sessions/:id` (poll). Async **self-practice setup worker** runs `extractMaterials()` (real Mistral OCR + local segmenters + QP-reference cutter, env-gated fakes); on success persists student-safe questions + consumes one paper `FOR UPDATE`; trial caps to 2 questions; mark schemes isolated in the service-only snapshot table. Standard; 8 web + 4 worker tests green. Not committed |
| 43 | Self-practice capture + upload + grading | 🟢 | ⬜ | Reuses Blocks 24, 25, 28 |
| 44 | Result sharing + revocation | 🟡 | ⬜ | `POST /api/v1/self-practice/sessions/:id/share` |

---

## Key schema reference (Blocks 08–09 output)

All migrations live in `supabase/migrations/`. The prefix number controls apply order.

| Migration file | Tables created |
|----------------|---------------|
| `001_identity.sql` | `auth_user_roles`, `teachers`, `students`, `admin_users` |
| `002_classroom.sql` | `batches`, `enrollments` |
| `003_assignments.sql` | `assignments`, `assignment_questions`, `assignment_deliveries` |
| `004_submissions.sql` | `submissions`, `submission_answers`, `answer_uploads`, `answer_upload_images`, `grade_results`, `grade_results_internal` |
| `005_processing.sql` | `batch_processing_runs`, `worker_jobs`, `ai_provider_calls`, `delivery_grading_snapshot` |
| `006_payments.sql` | `purchase_orders`, `payment_attempts`, `teacher_plan_periods`, `credit_lots`, `credit_transactions`, `payment_webhook_events`, `fulfillments`, `payment_refunds` |
| `007_admin_and_notify.sql` | `notifications`, `admin_audit_logs`, `push_tokens`, `idempotency_keys` |
| `008_queue.sql` | _(no tables — see Functions, triggers, and queues below)_ |
| `009_rls_identity.sql` | _(no tables — see Functions, triggers, and queues below)_ |
| `010_rls_classroom.sql` | _(no tables — see Functions, triggers, and queues below)_ |
| `011_rls_assignments.sql` | _(no tables — see Functions, triggers, and queues below)_ |
| `012_rls_submissions_processing.sql` | _(no tables — see Functions, triggers, and queues below)_ |
| `013_rls_payments_notify_admin.sql` | _(no tables — see Functions, triggers, and queues below)_ |
| `014_signup_identity_rpc.sql` | _(no tables — see Functions, triggers, and queues below)_ |
| `015_batch_join_code_rpc.sql` | _(no tables — see Functions, triggers, and queues below)_ |
| `016_enrollment_join_respond_rpc.sql` | _(no tables — see Functions, triggers, and queues below)_ |
| `017_enrollment_backfill_rpc.sql` | _(no tables — see Functions, triggers, and queues below)_ |
| `018_assignment_create_material.sql` | _(no tables — see Functions, triggers, and queues below)_ |
| `019_assignment_confirm_questions.sql` | _(no tables — alters `assignment_questions`; see Functions, triggers, and queues below)_ |
| `020_assignment_deliver.sql` | _(no tables — see Functions, triggers, and queues below)_ |
| `021_answer_upload.sql` | _(no tables — `answer-images` storage bucket + RPCs; see Functions, triggers, and queues below)_ |
| `022_submission_lifecycle.sql` | _(no tables — adds `answer_uploads.late_arrival`; submit/reopen/auto-close functions; tightens upload deadline locking; see Functions, triggers, and queues below)_ |
| `023_processing_worker.sql` | _(no tables — `start_batch_processing_run`, processing-worker dead-letter queue/RPC; see Functions, triggers, and queues below)_ |
| `024_grading_worker.sql` | _(no tables — grading context loader, completion/dead-letter RPCs, run-release helper, run-completed + grading dead-letter queue; CREATE OR REPLACEs `start_batch_processing_run`; see Functions, triggers, and queues below)_ |
| `025_webhook_fulfillment.sql` | _(no tables — paid-guard trigger + `fulfill_sslcommerz_webhook` atomic fulfillment RPC; see Functions, triggers, and queues below)_ |
| `026_credit_grant_spend.sql` | _(no tables — `grant_credit_lot` + `spend_credits` credit RPCs; see Functions, triggers, and queues below)_ |
| `027_admin_refund_grant.sql` | _(no tables — adds `teacher_plan_periods.revoked_at`/`revoked_reason`; `admin_grant_credits` + `admin_refund_order` + `admin_credit_balance` RPCs; see Functions, triggers, and queues below)_ |
| `028_teacher_feature_flags.sql` | `teacher_feature_flags` |
| `029_admin_dashboard.sql` | _(no tables — admin dashboard RPCs: feature-flag set, admin create, dead-letter list/dismiss/retry; see Functions, triggers, and queues below)_ |
| `030_paper_packs.sql` | `paper_packs` |
| `031_self_practice_sessions.sql` | `self_practice_sessions`, `self_practice_grading_snapshots` |

This table is enforced by `pnpm check:docs` (see `scripts/check-doc-drift.mjs`). Every backticked name in the second column must be a real `create table public.<name>` in the named migration, and every `create table` in a migration must appear here.

### Functions, triggers, and queues

Not enforced by the drift checker (these aren't tables) — kept here for navigation:

- **004:** `enforce_grade_results_release_invariant()` trigger — blocks setting `grade_results.results_released_at` until the parent submission is `results_ready`; immutable once set.
- **006:** `prevent_update_delete()` trigger function — attached to `credit_transactions`, `payment_refunds`, and `admin_audit_logs` (the last via 007) as the append-only guard.
- **007:** `jsonb_has_only_keys()` helper function — enforces the `notifications.metadata` allowlist.
- **008:** pgmq + pg_cron extensions. Queues: `enrollment_events`, `delivery_events`, `grading_jobs`, `notification_events`. Functions: `enqueue_grading_job()`, `read_queue_once()`, `pop_queue_once()`.
- **009:** RLS identity helpers and policies. Functions: `private.current_teacher_id()`, `private.current_student_id()`, `private.current_active_auth_uid()`, `private.auth_user_has_role()`, `private.is_admin()`, `private.teacher_has_active_plan()`.
- **010:** RLS classroom helpers, policies, and enrollment response RPC. Functions: `private.teacher_owns_batch()`, `private.student_is_or_was_in_batch()`, `private.batch_is_active()`, `teacher_set_enrollment_status()`.
- **011:** Assignment RLS helpers and invariant triggers. Functions: `private.teacher_owns_assignment()`, `private.assignment_has_delivery()`, `private.student_can_read_delivery()`, `private.teacher_can_read_delivery()`. Triggers freeze delivered assignment content, question content, delivery ownership, and published `questions_snapshot`.
- **012:** Submission/processing RLS helpers and invariant triggers. Functions: `private.student_can_read_grade_result()`, `private.student_can_mutate_submission_answer()`. Triggers enforce submission/answer/upload/grade owner columns and answer image storage immutability.
- **013:** Payment/notification/admin RLS helpers and invariant triggers. Function: `private.purchase_order_belongs_to_current_user()`. Triggers enforce notification read-at-only client updates, push token owner updates, and paid-order fulfillment matching.
- **014:** Signup identity RPC. Function: `public.create_signup_identity()` inserts `auth_user_roles` plus exactly one teacher/student profile in one service-role-only transaction for Block 13 signup APIs.
- **015:** Batch join-code RPC (Block 16). Extension: `pgcrypto`. Functions: `private.generate_join_code()` (10-char unambiguous alphabet), `public.teacher_rotate_batch_join_code(batch_id)` — rotates code in place, auto-rejects pending `requested` enrollments on that batch.
- **016:** Enrollment join/respond RPCs (Block 17). Functions: `public.student_join_batch_by_code(text)` (join-by-code upsert/reapply + hash-only invalid-code audit), `public.teacher_respond_to_enrollment(uuid, text)` (idempotent accept/reject + atomic `enrollment_events` enqueue on accept).
- **017:** Enrollment backfill RPCs (Block 18). Functions: `private.lock_assignment_delivery(uuid)` (shared per-delivery advisory lock), `public.delete_queue_message(text, bigint)` (queue ack wrapper), `public.backfill_enrollment_submissions(uuid)` (late-join submission slot backfill; idempotent via UNIQUE + `ON CONFLICT DO NOTHING`).
- **018:** Assignment create + material upload (Block 19). Storage buckets: `assignment-question-papers`, `assignment-mark-schemes` (private, PDF-only, 20 MiB). Schema: `assignments.qp_storage_path` and `ms_storage_path` nullable until upload. Functions: `public.teacher_create_assignment(...)`, `public.teacher_record_assignment_material(...)`.
- **019:** Teacher confirm questions (Block 21). Columns: `assignment_questions.question_text`, `assignment_questions.question_context` (JSONB). Function: `public.teacher_confirm_assignment_questions(uuid, jsonb)` — replaces question rows, sets `assignments.status = ready`, `extraction_status = confirmed`, `total_max_marks` from selected questions; re-derives per-question context from `draft_extraction` by `question_number` with draft-order fallback; maps API `mark_scheme_text` → `rubric_notes`.
- **020:** Assignment publish delivery (Block 22). Function: `public.teacher_deliver_assignment(uuid, uuid, timestamptz)` — active-plan owning teacher publishes a ready+confirmed assignment to an active owned batch, writes student-safe object-form `questions_snapshot`, writes worker/teacher-only `delivery_grading_snapshot`, and creates `not_started` submissions + selected-question answer slots atomically. Trigger: `private.prevent_assignment_question_insert_delete_after_delivery()` blocks post-delivery `assignment_questions` insert/delete replacement.
- **021:** Answer upload signed URLs (Block 25). Storage bucket: `answer-images` (private, JPEG/PNG, 2 MiB/object — no read policy so unauthenticated GET → 403). Functions: `public.student_initiate_answer_upload(uuid, integer)` — ownership/mutability-checked, supersedes the current upload, resets the answer to `not_started`, inserts a new `answer_uploads` + per-page `answer_upload_images` rows, returns rows to sign; `public.student_finalize_answer_upload(uuid, integer)` — only finalizes the owned current upload, marks `uploaded_at`, and flips the parent `submission_answers.status` to `uploaded` (idempotent).
- **022:** Submission lifecycle (Block 26). Column: `answer_uploads.late_arrival`. Functions: `public.student_submit_submission(uuid)` (owner submits an open-delivery submission; idempotent), `public.student_reopen_submission(uuid)` (owner reopens a submitted submission while the delivery is open; reopen_count++), `public.auto_close_overdue_deliveries()` (pg_cron every minute — closes published deliveries past deadline, auto-submits `in_progress`, marks `not_started` missed, enqueues `delivery_closed` events to the `delivery_events` queue). Replaces upload RPC behavior to require the shared delivery lock, reject new `student_initiate_answer_upload` calls after close/deadline, and add finalize's 60s post-close grace (`late_arrival`) plus the `not_started`→`in_progress` bump. pg_cron job: `auto-close-overdue-deliveries`.
- **023:** Processing worker (Block 27). Functions: `public.start_batch_processing_run(uuid, text, text, integer, uuid)` (service-only atomic start/hold/complete path for closed deliveries; reuses `private.lock_assignment_delivery`, enforces the Block 26 60s grace, locks `submitted` submissions when processing starts, and calls `enqueue_grading_job()` once per current uploaded answer) and `public.enqueue_processing_worker_dead_letter(jsonb)` (service-only PGMQ dead-letter enqueue). Queue: `processing_worker_dead_letters`.
- **024:** Grading dispatch worker (Block 28). Functions: `public.load_grading_job_context(uuid, uuid, uuid)` (service-only; returns the student-safe question text/marks from `questions_snapshot` + worker-only `mark_scheme_text` from `delivery_grading_snapshot` + ordered image paths; `actionable=false` for stale jobs; resilient to both object-form and bare-array snapshot shapes), `public.complete_grading_job(...)` (service-only atomic: writes `grade_results` + `grade_results_internal` for `graded`/`blank`/`input_unreadable`, records `system_failure` on the answer only, decrements `batch_processing_runs.pending_count` gated on flipping the `worker_jobs` ledger row terminal, and releases the run when it was the last job), `public.dead_letter_grading_job(...)` (service-only terminal dead-letter; records `system_failure`, advances + releases so a poisoned job never strands a run), `private.release_processing_run(uuid)` (shared release; submissions→`results_ready` **before** `grade_results.results_released_at` per the 004 invariant; run+delivery→`completed`), `public.enqueue_run_completed_event(jsonb)` (service-only `RunCompletedEvent`→`notification_events`), `public.enqueue_grading_job_dead_letter(jsonb)` (service-only diagnostic enqueue). `CREATE OR REPLACE public.start_batch_processing_run(...)` forward-fixes the Block 27 zero-upload `completed` path to release submissions and emit `RunCompletedEvent` (all other behavior byte-identical to 023). Queue: `grading_jobs_dead_letters`. New SQLSTATEs: `P2801`–`P2804`.

- **025:** Webhook fulfillment (Block 33). Trigger: `private.enforce_paid_transition_is_service_only()` on `purchase_orders` (before insert/update) — rejects a `status → 'paid'` transition from client roles (`anon`/`authenticated`); the fulfillment RPC (postgres owner) and the service-role webhook handler are allowed. Defense-in-depth atop migration 013's revoke-all. Function: `public.fulfill_sslcommerz_webhook(uuid, uuid, text, text, integer, jsonb)` (service-only; one atomic transaction: audits `payment_webhook_events`, marks order `paid` + attempt `succeeded`, inserts `fulfillments`, and either a `teacher_plan_periods` + `included` `credit_lots` or a `topup` `credit_lots`, plus a `credit_transactions` `grant`; order-level idempotency via `fulfillments.purchase_order_id UNIQUE`; amount + attempt↔order anti-tamper; reads credits/validity from the order's frozen `item_snapshot`). New SQLSTATE: `P3301` (unsupported purchase_type → rollback → handler 500).

- **026:** Credit grant + spend (Block 34). Functions: `public.grant_credit_lot(uuid, integer, text, uuid, uuid, timestamptz)` (service-only; inserts one `credit_lots` + one `credit_transactions` `grant`; defaults `expires_at` to now()+90d; raises `P3401` on amount≤0, `P3402` on `topup` without order or `included` without plan period) and `public.spend_credits(uuid, integer, uuid)` (service-only; atomic all-or-nothing multi-lot spend — locks the active plan + eligible lots `for update`, spends `included` first then earliest-expiring, writes one `spend` `credit_transactions` row per lot, sets a drained lot `exhausted`; returns `(success, remaining_total)`; no active plan or balance < amount → `(false, balance)` with zero writes; raises `P3403` on amount<0). New SQLSTATEs: `P3401`–`P3403`. Run-level deduction is not yet wired into `start_batch_processing_run` (deferred — see Block 34 scope note).

- **027:** Admin refund + grant (Block 35). Columns: `teacher_plan_periods.revoked_at`, `teacher_plan_periods.revoked_reason`. Functions (service-only): `private.admin_credit_balance(uuid)` (admin accounting balance = Σ remaining over all lots + Σ `clawback`/`admin_adjustment` deltas; may go negative), `public.admin_grant_credits(uuid, uuid, integer, text, timestamptz)` (reuses `grant_credit_lot` for an `admin_granted` lot + one atomic `admin_audit_logs` `credit_grant` row; `P3501` on missing teacher), `public.admin_refund_order(uuid, uuid, text)` (atomic refund of a `paid` order under `for update`: revokes the benefit — credit-lot fulfillment → lot `status='revoked'` + `clawback` txn `-granted_amount`, history preserved; plan fulfillment → period `revoked` + `revoked_at`/`_reason` + revoke included lot + clawback — records a `payment_refunds` `requested` row, flips the order to `refunded`, appends a `refund` audit row; `P3502` missing / `P3503` not refundable). New SQLSTATEs: `P3501`–`P3503`. Step-up auth is a stateless HMAC token (`apps/web/src/lib/api/step-up.ts`, no table).

- **028:** Teacher feature flags (Block 36). Table `teacher_feature_flags` (per-teacher gate; `unique(teacher_id, flag_key)`; RLS enabled, **service-only** — no authenticated/anon policies). `set_updated_at` trigger. The grading worker reads the `'real_grading'` flag via `isRealGradingEnabledFor` (also honours `USE_REAL_GRADING` env); `AI_GRADING_KILL_SWITCH` routes jobs to dead-letter `provider_killed`. No new SQLSTATEs. The real-vs-fake grader selection + `ai_provider_calls` cost instrumentation live in `packages/grading` (`instrumentGrader`) + `apps/worker` (additive optional deps; the committed Block 28 fake path is unchanged).

- **029:** Admin support dashboard (Block 39). No tables. Service-only `security definer` RPCs, each writing an `admin_audit_logs` row atomically: `admin_set_teacher_feature_flag(admin, teacher, flag_key, enabled)` (upsert `teacher_feature_flags`; `P3901` teacher missing), `admin_create_admin_user(actor_admin, new_auth_user_id, full_name, email)` (`auth_user_roles` + `admin_users`; auth user pre-created by the API handler; `P3904` identity conflict), `admin_list_dead_letter_grading_jobs(limit)` (reads `pgmq.q_grading_jobs_dead_letters`), `admin_dismiss_dead_letter_grading_job(admin, msg_id, reason)` (`pgmq.delete` + audit; `P3903` missing), and `admin_retry_dead_letter_grading_job(admin, msg_id, reason)` — reopens the run for **one** answer (run→`processing`, `pending_count`+1, re-locks only that submission, answer→`uploaded`, resets the `worker_jobs` ledger token, re-enqueues `grading_jobs`), then `pgmq.delete`s the dead-letter + audits; only the retried submission is reverted so the 004 release invariant holds for every other student (`P3902` not retryable / `P3903` missing). New SQLSTATEs: `P3901`–`P3904`.

- **030:** Student paper packs (Block 41). Table `paper_packs` (`student_id`→students, nullable `purchase_order_id`→purchase_orders, `papers_purchased`>0, `papers_remaining` 0..purchased, `expires_at` NOT NULL, `status` active/exhausted/expired/revoked; index `(student_id,status,expires_at)`; **unique partial** `(purchase_order_id) WHERE NOT NULL`; `set_updated_at` trigger). Adds the deferred FK `fulfillments.paper_pack_id → paper_packs(id)` ON DELETE RESTRICT. RLS: student-own SELECT (`private.current_student_id()`) + admin SELECT; **no client write policies** (service-only). `CREATE OR REPLACE public.fulfill_sslcommerz_webhook(...)` adds a `student_paper_pack` branch (reads `papers_total`/`validity_days` from `item_snapshot`, inserts one `paper_packs` row + one `paper_pack` `fulfillments` row; **no** credit-lot/plan/ledger writes; raises `P3301` on missing/≤0 `papers_total`) — `teacher_plan`/`teacher_topup` branches byte-identical to 025; the final `else` still raises `P3301` for unknown types. Order create + checkout (`apps/web/src/lib/payments/{create-order,checkout}.ts`) made role-aware; `PRODUCT_ROLE_FORBIDDEN` added to the API error union; student price book `paper_pack_3/5/10` in `packages/contracts/src/price-book/v1.ts`. No new SQLSTATEs.
- **031:** Self-practice session setup (Block 42). Table `self_practice_sessions` (`student_id`→students, nullable `paper_pack_id`→paper_packs, `funding_type` trial/paid_pack/admin_granted, nullable `qp_storage_path`/`ms_storage_path` + size/sha, `setup_status` pending/setup_complete/setup_failed, `extracted_questions` jsonb **student-safe only**, `status` active/archived/trial_archived; CHECK that paid↔pack link; indexes `(student_id,status,created_at)` + `(student_id,subject,created_at)`; `set_updated_at`). Service-only table `self_practice_grading_snapshots` (`self_practice_session_id` PK→sessions ON DELETE CASCADE, `per_question` jsonb mark schemes; RLS on, **no SELECT grant / no policy** → unreachable by students/teachers, service_role only). RLS on sessions: student-own SELECT (`private.current_student_id()`) + admin SELECT; **no client writes**. Private buckets `self-practice-question-papers` / `self-practice-mark-schemes` (PDF, 20 MiB). pgmq queue `self_practice_setup`. RPCs: `create_trial_self_practice_session(p_student_id,…)` + `create_paid_self_practice_session(p_student_id,…)` (**service-role only**, called via service client with a JWT-verified student id so the `has_used_trial` write clears the 009 student-guard trigger; trial atomic per design 11 §10; paid validates+links a usable pack, no decrement), `student_record_self_practice_material(uuid,text,text)` + `student_start_self_practice_setup(uuid)` (authenticated, current_student_id, prefix-checked, enqueues), `complete_self_practice_setup(uuid,jsonb,jsonb,jsonb,jsonb)` + `fail_self_practice_setup(uuid,jsonb)` (service-only; complete consumes one pack paper `FOR UPDATE` on success, idempotent; raises `P3506` on concurrent oversell). New SQLSTATEs `P3501`–`P3507`.

**Append-only tables** (DELETE and UPDATE both blocked by trigger):
- `credit_transactions` — financial ledger
- `admin_audit_logs` — security audit trail
- `payment_refunds` — refund ledger

**Split tables** (sensitive fields separated for column-level access control):
- `grade_results` (student/teacher visible) + `grade_results_internal` (service-role only: `raw_model_output`, `confidence_score`, `prompt_version`, `model_id`)
- `assignment_deliveries.questions_snapshot` (student-safe) + `delivery_grading_snapshot` (worker/teacher only: mark scheme)
