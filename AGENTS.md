# Bujhchi — Agent Entry Point

You are working on **Bujhchi**, a teacher-led AI assessment platform for O/A-Level batches. Read this file first, then the docs it points to.

## Start here

1. `design/99999-build-order.md` — the 44-block build order. Source of truth for what to build next and at what ceremony level (🟢 Lean / 🟡 Standard / 🔴 Rigorous).
2. `design/901-lean-workflow.md` — what 🟢 Lean and 🟡 Standard require.
3. `design/999. Workflow.md` — what 🔴 Rigorous requires.
4. `design/902-founder-tool-workflow.md` — which tool does which job.
5. `docs/workflows/` — current and historical block mini-specs.
6. `docs/ai/compass/` — per-module ownership and patterns.
7. `docs/ai/consumer-registry.yaml` — blast-radius tracking for public surfaces.
8. `ui/` — **for any `ui` / `logic+ui` block:** the realized design system (tokens + per-screen mockups). Read the matching `ui/screens-*.jsx` and build against `ui/tokens.css`. This is the visual source of truth; `design/08-visual-direction-notes.md` is only the intent. See `ui/README.md`.

Cursor-specific behaviour is enforced by `.cursor/rules/bujhchi-blocks.mdc` (always on). Claude-specific behaviour is enforced by `CLAUDE.md` and `.claude/skills/bujhchi-block-workflow/SKILL.md`. **For Blocks 14–18:** mandatory Opus plan → Kimi plan review → implement → review → validate — see the handoff override at the top of that rule and `docs/workflows/cursor-handoff-blocks-14-18.md`. Do not skip the CLIs.

## Current state

- **Committed blocks:** 01–29 (Block 29 in `383e549 block 29`; Blocks 30–33 are validated but **not yet committed**). Block 22 in `e0ea504 block 22 done`; Block 23 (student dashboard + question view, mobile) in `9865289 block 23 done`; Block 24 (answer image capture, mobile) in `847a9a6 block 24`; Block 25 (answer upload to storage, signed URLs) in `19642df block 25 done` plus follow-up upload lifecycle/docs hardening; Block 26 in `9a2f893 block 26 done`; Block 27 (processing worker with adapters) in `3905faa block 27`; Block 28 (grading dispatch worker + release-when-done) in the Block 28 commit.
- **Block 26:** Submit + reopen + deadline auto-submit worker — complete and committed (`9a2f893`). Migration `022_submission_lifecycle.sql`: `student_submit_submission`/`student_reopen_submission` RPCs; `auto_close_overdue_deliveries()` pg_cron job (closes overdue published deliveries, auto-submits `in_progress`, marks `not_started` missed, enqueues `delivery_closed` to `delivery_events`); extends upload RPCs with shared delivery locking, deadline-gated initiate, a 60s finalize grace (`answer_uploads.late_arrival`), and the `not_started`→`in_progress` finalize bump. APIs `POST /api/v1/submissions/:id/{submit,reopen}`. Built hybrid Standard+Rigorous: Codex CLI authored the blinded test suite (20 tests); OpenCode Kimi review completed and the delivery-lock/deadline gaps were fixed.
- **Block 27:** Processing worker with adapters — complete and committed (`3905faa block 27`). Migration `023_processing_worker.sql` adds `start_batch_processing_run()` and `enqueue_processing_worker_dead_letter()`, creates `processing_worker_dead_letters`, enforces the Block 26 60s late-finalize grace before run creation, locks `submitted` submissions into `locked_for_processing` only when processing is allowed, creates/holds/completes one idempotent `batch_processing_runs` row per delivery, and queues one `grade_assignment_answer_upload` `worker_jobs` ledger row + `pgmq:grading_jobs` message per current uploaded answer. `apps/worker` has `processing:once` with an injected `CreditChecker` seam. (Block 28's migration `024` forward-fixed the zero-upload path so its `completed` run also releases submissions to `results_ready` and emits a `RunCompletedEvent`.)
- **Block 28:** Grading dispatch worker + release-when-done — complete and committed (🔴 Rigorous). Migration `024_grading_worker.sql` adds `load_grading_job_context()` (student-safe question + worker-only mark scheme + image paths; resilient to both questions_snapshot shapes), `complete_grading_job()` (atomic: writes `grade_results` + `grade_results_internal` for `graded`/`blank`/`input_unreadable`, records `system_failure` on the answer only, decrements `pending_count` gated on the `worker_jobs` ledger token, releases the run when last), `dead_letter_grading_job()` (records `system_failure`, advances + releases so a poisoned job never strands a run), `private.release_processing_run()` (submissions→`results_ready` before `grade_results.results_released_at`, per the 004 invariant), `enqueue_run_completed_event()` + `enqueue_grading_job_dead_letter()`, and the `grading_jobs_dead_letters` queue. `apps/worker` gains a `grading-worker/` module (`grading:once`) with injected `Grader` (default `fakeGrade`) and `imageFetcher` (default `answer-images` download) seams. `RunCompletedEvent` added to `packages/types`. Release-gated: students/teachers still cannot read raw `grade_results` (no new policy added — sanitized read surface is Blocks 29/31); `grade_results_internal` stays service-role only. Validated: `supabase db reset` (024 clean), `db:types`, apps-worker 30/30 (8 grading-worker tests), apps-web 113/113, grading 47/47, rls:11, typecheck, check:docs, git diff --check, Kimi delta review passed.
- **Block 25:** Answer upload to storage (signed URLs) — complete. Migration `021_answer_upload.sql` (`answer-images` private bucket + `student_initiate_answer_upload`/`student_finalize_answer_upload` RPCs); APIs `POST /api/v1/uploads/initiate` + `POST /api/v1/uploads/:id/finalize`. Two-step direct-to-Storage: server verifies ownership, creates `answer_uploads` + `answer_upload_images` rows, returns Supabase signed upload URLs; device/test client PUTs bytes directly to Storage; finalize flips the current upload's answer to `uploaded`. Replacement initiate supersedes the previous current upload and resets answer status until the new current upload finalizes. Built hybrid Standard+Rigorous: Codex CLI authored the test suite blinded from the implementer, Kimi k2.6 reviewed.
- **Block 20:** Question + mark scheme extraction from PDFs — complete, with corrected per-question source context. `extractMaterials()` in `packages/domain/src/assignments/` is a pure domain orchestrator with injected OCR/segmentation ports, a QP-only context-PDF cutter port, and audit recording; it enforces the 60-page cap, model-output validation, mark-scheme alignment, clipped-region QP mini-PDF context documents, safe error taxonomy, cost aggregation, and provider-call audit semantics.
- **Block 21:** Teacher confirms questions (web) — complete. Migration `019_assignment_confirm_questions.sql`; APIs `GET question-review`, `GET material-read-urls`, `POST confirm-questions`; review UI at `/teacher/assignments/:id/review`. Confirm uses `teacher_confirm_assignment_questions` RPC behind the API route (no direct client writes to raw assignment tables). Assignment status on confirm is `ready` (not `ready_to_deliver`). Mark scheme persists in `rubric_notes`; student surfaces still must not expose it.
- **Block 22:** Publish delivery + create submission slots — complete and committed (`e0ea504`). Migration `020_assignment_deliver.sql`; API `POST /api/v1/assignments/:id/deliver`; RPC `teacher_deliver_assignment`; writes student-safe `questions_snapshot`, worker/teacher-only `delivery_grading_snapshot`, `not_started` submissions, and selected-question answer slots atomically. No processing run, queue event, grading, storage, or student read UI is created in this block.
- **Block 29:** Full Results screen (web) — 🟢 Lean, committed (`383e549 block 29`). Teacher server page at `/teacher/deliveries/[id]/results` renders the per-student-per-question marks grid for one delivery. Data loader `apps/web/src/lib/teacher/full-results.ts` (`loadDeliveryFullResults`) uses the service-role client with an explicit `delivery.teacher_id` ownership check (teachers have no RLS read on `submission_answers`/`grade_results`, which are admin-only) — mirrors the student-deliveries read pattern. Marks come from `submission_answers` (`awarded_marks`/`max_marks`/`status`); columns from `assignment_questions` selecting only student-safe columns (never `rubric_notes`); the path never reads `grade_results`/`teacher_feedback`. Returns `forbidden` for a non-owning teacher (page calls Next `forbidden()` → HTTP 403 via `app/forbidden.tsx`; enabled `experimental.authInterrupts` in `next.config.mjs`) and `not_found` for unknown deliveries.
- **Block 30:** Class Diagnosis generation + screen — 🟡 Standard, validated and **not yet committed**. Pure `domain.grading.generateClassDiagnosis()` (`packages/domain/src/grading/class-diagnosis.ts`, no IO) turns a delivery's graded answers into a `ClassDiagnosis` (new type in `packages/types`): eligible/excluded counts, top weak points (tag aggregation over graded answers), students-to-check-in, notable performers, summary sentence — rule-based, no AI (real AI is Block 36). New `apps/worker/src/notification-worker/` (`notifications:once`) consumes `RunCompletedEvent` from the `notification_events` queue (emitted by Block 28's grading worker) and persists the snapshot to `assignment_deliveries.class_diagnosis_snapshot` (+ `class_diagnosis_generated_at`/`_model_id`/`_prompt_version`) via a service-client conditional update — **no migration** (columns existed since `003`; the `011` freeze triggers only gate `questions_snapshot`/owner columns). Idempotent: the `is null` guard makes redelivery a no-op; generation failure leaves the (already-released) run intact and logs an alert for manual rerun. Web screen `/teacher/deliveries/[id]/diagnosis` reads ONLY the stored snapshot (never recomputes), with the same `forbidden()`/`notFound()` ownership pattern as Block 29. This worker is the foundation Block 38 extends to also send pushes. Validated: full typecheck (11 projects), web build, `check:docs`, domain 20/20, apps-worker 33/33 (3 notification-worker), apps-web class-diagnosis 3/3, Kimi adversarial pass.
- **Block 31:** Student Progress + answer evidence viewer — 🟡 Standard, validated and **not yet committed**. New API `GET /api/v1/evidence/answer-images/:id` → `{ signed_url, page_order }` (120s TTL, matches Block 25); auth is the teacher who owns the batch **or** the student who uploaded it (service-client lookup + explicit ownership, since `answer_upload_images` is admin-only under RLS), returning 401/403/404 (`EVIDENCE_NOT_FOUND`) appropriately. Two teacher web screens: Student Progress `/teacher/students/[studentId]/batches/[batchId]` (`lib/teacher/student-progress.ts` — one student's deliveries in a batch with marks + weak-point tags) and the evidence viewer `/teacher/answers/[answerId]/evidence` (`lib/evidence/answer-evidence.ts` — the answer's images as server-minted signed URLs side-by-side with `teacher_feedback`). Block 29 Full Results graded/blank/unreadable/failed cells now link to the viewer (added `answer_id` to the cell shape). `SignedEvidenceUrlResponse` in `packages/contracts`; `EVIDENCE_NOT_FOUND` added to the API error union. No migration, no RLS change. Validated: full typecheck (11 projects), web build (4 routes registered), `evidence.test.ts` 4/4, `student-progress.test.ts` 2/2, `full-results.test.ts` 3/3 (wiring regression fixed), `check:docs`, Kimi adversarial pass.
- **Block 32:** Purchase order + SSLCOMMERZ checkout init — 🔴 Rigorous, validated and **not yet committed**. APIs `POST /api/v1/payments/orders` (teacher auth, `Idempotency-Key` required; client sends only `product_type`, server resolves the price from price-book v1 and snapshots it into `purchase_orders.item_snapshot`; tampered amounts ignored) and `POST /api/v1/payments/orders/:order_id/checkout-sessions` (no body; 30-min order window; creates a `payment_attempts` row and returns the gateway `redirect_url`). Price book lives in `packages/contracts/src/price-book/v1.ts` (`resolvePriceBookEntry`); payment contracts in `packages/contracts/src/payments.ts`. The SSLCOMMERZ provider lives behind a `SslcommerzGateway` interface in `packages/integrations/src/payments/` whose request/response fields mirror the real v4 session API — a deterministic **fake** backs tests, the **real** adapter (`sslcommerz.ts`) is coded but env-gated (`SSLCZ_STORE_ID`/`SSLCZ_STORE_PASSWD`); `getSslcommerzGateway()` returns the fake whenever creds are absent. Routes use the service-role client + explicit `teacher_id` ownership (payment tables are select-only for `authenticated` under RLS). **No migration, no RLS change.** Errors: `INVALID_PRODUCT_TYPE`, `ORDER_NOT_FOUND`, `ORDER_FORBIDDEN`, `ORDER_NOT_CHECKOUTABLE`, `GATEWAY_INIT_FAILED`. Validated: full typecheck (11 projects), `apps/web` payments 11/11, `check:docs`, `git diff --check`. Built under a **declared Rigorous process exception** (Codex/Kimi unavailable in-env) — independent Kimi spec+diff review still owed before acceptance. Contract: `docs/workflows/block-32-purchase-order-checkout-contract.md`. **Live SSLCOMMERZ subscription still deferred** (no creds wired).
- **Block 33:** SSLCOMMERZ webhook + fulfillment — 🔴 Rigorous, validated and **not yet committed**. `POST /api/v1/webhooks/sslcommerz` (unauthenticated; security = IPN signature). The handler (`apps/web/src/lib/payments/webhook.ts`) reads the raw `x-www-form-urlencoded` IPN, verifies the SSLCOMMERZ MD5 `verify_sign` (pure crypto in `packages/integrations/src/payments/webhook.ts` — `verifySslcommerzIpnSignature`/`signSslcommerzIpnPayload`, no subscription/network), then calls `public.fulfill_sslcommerz_webhook` (migration `025_webhook_fulfillment.sql`) which, in **one transaction**, audits `payment_webhook_events`, marks the order `paid` + attempt `succeeded`, inserts a `fulfillments` row, and grants the benefit (plan → `teacher_plan_periods` + `included` `credit_lots`; top-up → `topup` `credit_lots`) with a `credit_transactions` `grant`. Order-level idempotency via `fulfillments.purchase_order_id UNIQUE` (replay/different-tran_id → no-op `already_fulfilled`); amount + attempt↔order anti-tamper (`WEBHOOK_AMOUNT_MISMATCH`/`WEBHOOK_ATTEMPT_MISMATCH`); any error → 500 full rollback → provider retries. Migration 025 also ships the **deferred** `purchase_orders.status → 'paid'` service-role-only guard trigger (Block 32 D3). Credits/validity read from the order's frozen `item_snapshot`. Errors: `WEBHOOK_SIGNATURE_INVALID` (400), `WEBHOOK_AMOUNT_MISMATCH`/`WEBHOOK_ATTEMPT_MISMATCH` (422), `WEBHOOK_ORDER_NOT_FOUND` (404), `WEBHOOK_NOT_CONFIGURED` (503). Validated: `supabase db reset` (025 clean), `db:types`, full typecheck (11 projects), `apps/web` 147/147 (10 webhook tests), `rls:11`, `check:docs`, `git diff --check`. Built under a **declared Rigorous process exception** (Codex unavailable; Kimi/`opencode` still times out non-interactively in-env — substituted an adversarial self-review that found + fixed the `value_a`-swap gap) — independent Kimi spec+diff review still owed before acceptance. Contract: `docs/workflows/block-33-webhook-fulfillment-contract.md`. **Live SSLCOMMERZ subscription + `validationserverAPI` callback still deferred.**
- **Next:** Block 34 (credit lot grant + spend / real `creditChecker`) — `packages/credits` (`grantCredits`, `spendCredits`, `realCreditChecker`); drop the real checker into Block 27's worker. The **live** SSLCOMMERZ subscription remains deferred (beta uses admin manual grant) — see `docs/ai/block-status.md` payment strategy.
- **Launch targets:** July 23 2026 teacher beta · August 15 2026 student self-practice.

Update this section after each accepted block. Don't let it go stale.

## Cursor handoff

`docs/workflows/cursor-handoff-blocks-14-18.md` covers Blocks 17-18. Blocks 14–18 are complete and committed; do not rerun them.

## Repo shape

```
apps/web/         Next.js — UI + /api/v1 route handlers (scaffold)
apps/mobile/      Expo — teacher/student app (Block 03 spike done)
apps/worker/      background jobs — Block 18 enrollment backfill run-once worker
packages/types/   shared TS contracts — single source of truth for cross-package types
packages/contracts/  request/response schemas (Zod, planned)
packages/domain/  pure business rules (placeholder modules)
packages/db/      Supabase migrations + generated types (Block 07)
packages/integrations/  server-only adapters (planned)
packages/shared/  utils, request-id helpers
packages/ui/      shared components (planned)
packages/grading/ prompt, eval runner, grade() adapter — real code
supabase/         local config + migrations (Block 07)
docs/ai/          compasses + consumer registry
docs/workflows/   per-block mini-specs
design/           product, architecture, schema, RLS, workflows
ui/               realized design system — tokens*.css + per-screen mockups (source of truth for UI work; see ui/README.md)
reference/        old prototypes — IGNORED by AI context
```

## Tool roles (by block mode)

The block's mode (🟢/🟡/🔴 from `design/99999-build-order.md`) decides who conducts the work. Tool allocation is defined in `design/902-founder-tool-workflow.md`.

| Mode | Conductor | Plan | Implement | Review | Approve |
|---|---|---|---|---|---|
| 🟢 Lean | Cursor | Cursor mini-spec | Cursor | Cursor self-review | Monir |
| 🟡 Standard | Cursor | Cursor mini-spec + error table | Cursor | Cursor self-review + 1 OpenCode Kimi pass | Monir |
| 🔴 Rigorous | **Codex** (Cursor = fallback) | Claude Opus contract pack | Codex blind (Cursor fallback) | OpenCode Kimi contract + safety; GLM hidden tests | Monir |

CLIs: Opus — `claude -p`; Kimi — `opencode run -m opencode-go/kimi-k2.6`; GLM — `opencode run -m opencode-go/glm-5.1`. Codex is reserved for 🔴 Rigorous (its conductor) and rare large mechanical refactors — keep it off 🟢/🟡 blocks.

No tool plans, implements, reviews, and approves its own work. For 🟢/🟡, the human self-review (and the Kimi pass on 🟡) is the independent check; for 🔴, the full ritual enforces role separation.

## Validation commands

Shell: **PowerShell** on Windows. Use `$env:VAR = ...` syntax, not `export VAR=...`.

- `pnpm install` — install workspace deps (pnpm, not npm).
- `pnpm test` — run all package tests.
- `pnpm test:grading` — run grading vitest (34 tests, must stay green).
- `pnpm typecheck` — repo-wide typecheck.
- `pnpm db:start` — start local Supabase (requires Docker Desktop running).
- `pnpm exec supabase db reset --workdir .` — wipe and re-apply all migrations from scratch.
- `pnpm migrate` — apply pending migrations against running local Supabase.
- `pnpm db:types` — regenerate `packages/db/src/types.ts` from current schema.
- `pnpm --filter @bujhchi/db typecheck` — typecheck the db package (catches broken generated types).
- Block 08 smoke test (PowerShell): `$env:SUPABASE_SERVICE_ROLE_KEY = (pnpm exec supabase status -o json | ConvertFrom-Json).SERVICE_ROLE_KEY; node packages/db/tests/smoke-08.mjs`
- Block 09 smoke test (PowerShell): `$env:SUPABASE_SERVICE_ROLE_KEY = (pnpm exec supabase status -o json | ConvertFrom-Json).SERVICE_ROLE_KEY; node packages/db/tests/smoke-09.mjs`
- Block 10 RLS test (PowerShell): `$status = pnpm exec supabase status -o json | ConvertFrom-Json; $env:SUPABASE_SERVICE_ROLE_KEY = $status.SERVICE_ROLE_KEY; $env:SUPABASE_ANON_KEY = $status.ANON_KEY; node packages/db/tests/rls.mjs`
- Block 11 RLS test (PowerShell): `$status = pnpm exec supabase status -o json | ConvertFrom-Json; $env:SUPABASE_SERVICE_ROLE_KEY = $status.SERVICE_ROLE_KEY; $env:SUPABASE_ANON_KEY = $status.ANON_KEY; node packages/db/tests/rls-11.mjs`
- Block 12 seed smoke (PowerShell): `$status = pnpm exec supabase status -o json | ConvertFrom-Json; $env:SUPABASE_SERVICE_ROLE_KEY = $status.SERVICE_ROLE_KEY; $env:SUPABASE_ANON_KEY = $status.ANON_KEY; pnpm smoke:12`
- Block 13 signup API tests (PowerShell): `$status = pnpm exec supabase status -o json | ConvertFrom-Json; $env:SUPABASE_SERVICE_ROLE_KEY = $status.SERVICE_ROLE_KEY; $env:SUPABASE_ANON_KEY = $status.ANON_KEY; $env:NEXT_PUBLIC_SUPABASE_URL = $status.API_URL; $env:NEXT_PUBLIC_SUPABASE_ANON_KEY = $status.ANON_KEY; pnpm --filter apps-web test`
- Block 14 web auth (PowerShell): same env as Block 13 signup tests; `pnpm --filter apps-web test` includes `apps/web/tests/auth-login.test.ts`. Optional browser check: `pnpm --filter apps-web dev` then open `http://localhost:3000/login`.
- Block 16 batch APIs (PowerShell): same env as Block 13; `pnpm exec supabase db reset --workdir .`; `pnpm rls:10`; `pnpm --filter apps-web test` includes `apps/web/tests/batches.test.ts`.
- Block 18 enrollment backfill (PowerShell): `$status = pnpm exec supabase status -o json | ConvertFrom-Json`; set `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_ANON_KEY`, `NEXT_PUBLIC_SUPABASE_URL`; `pnpm exec supabase db reset --workdir .`; `pnpm db:types`; `pnpm --filter apps-worker test`; optional `pnpm --filter apps-worker backfill:once`.
- Block 19 assignment APIs (PowerShell): same env as Block 13; `pnpm exec supabase db reset --workdir .`; `pnpm db:types`; `pnpm rls:11`; `pnpm --filter apps-web test` includes `apps/web/tests/assignments.test.ts`.
- Block 17 enrollment APIs (PowerShell): same env as Block 13; `pnpm exec supabase db reset --workdir .`; `pnpm db:types`; `pnpm rls:10`; `pnpm --filter apps-web test` includes `apps/web/tests/enrollments.test.ts`.
- Block 22 publish delivery (PowerShell): same env as Block 13; `pnpm exec supabase db reset --workdir .`; `pnpm db:types`; `pnpm --filter @bujhchi/db typecheck`; `pnpm rls:11`; `pnpm --filter apps-web test`; `pnpm --filter apps-worker test`; `pnpm typecheck`; `pnpm test`; `pnpm check:docs`; `git diff --check`.
- `pnpm db:seed` — creates one teacher with active included credits, one batch, one delivery with a grading snapshot, and three enrolled students with submissions.

## Operating defaults

- One block per session. Don't widen scope to the next block.
- pnpm only. Don't reintroduce `package-lock.json`.
- snake_case JSON and SQL; kebab-case URLs; ISO 8601 UTC timestamps; money in integer paisa.
- Never edit `reference/` unless explicitly mining prototypes.
- Never commit unless explicitly asked.

## When in doubt

Ask. The cost of asking a clarifying question is far less than the cost of widening a 🔴 block's scope or producing a spec the user has to throw away.
