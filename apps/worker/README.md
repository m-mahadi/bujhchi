# apps/worker

Background worker for async platform work.

## Block 18 — enrollment backfill

When a teacher accepts a student into a batch that already has published deliveries, Block 17 enqueues an `EnrollmentActivatedEvent` on the `enrollment_events` PGMQ queue. This worker consumes those messages and backfills `not_started` submission slots.

Run once against the local queue (service-role env required):

```powershell
$status = pnpm exec supabase status -o json | ConvertFrom-Json
$env:SUPABASE_SERVICE_ROLE_KEY = $status.SERVICE_ROLE_KEY
$env:NEXT_PUBLIC_SUPABASE_URL = $status.API_URL
pnpm --filter apps-worker backfill:once
```

Tests: `pnpm --filter apps-worker test`

## Block 27 — processing worker

When `auto_close_overdue_deliveries()` closes a delivery, it enqueues a `DeliveryClosedEvent` on `delivery_events`. This worker consumes that event after the 60s late-finalize grace has elapsed, calls the injected `CreditChecker`, and invokes `start_batch_processing_run()` to atomically create/hold/complete the processing run.

Run once against the local queue (service-role env required):

```powershell
$status = pnpm exec supabase status -o json | ConvertFrom-Json
$env:SUPABASE_SERVICE_ROLE_KEY = $status.SERVICE_ROLE_KEY
$env:NEXT_PUBLIC_SUPABASE_URL = $status.API_URL
pnpm --filter apps-worker processing:once
```

Since **Block 34**, the default `CreditChecker` is `realCreditChecker` from `@bujhchi/credits` (it reads real plan + lot state: `inactive_plan` / `insufficient` / `ok`); tests still inject a fake to force each outcome. This worker only queues `grade_assignment_answer_upload` jobs; it does not execute grading or write results. Real run-level credit **deduction** during grading is a tracked follow-up — `start_batch_processing_run` is still called with `p_credit_spend_per_answer = 0` (`spendCredits` is built + tested in `@bujhchi/credits`, not yet adopted here).

## Block 28 — grading dispatch worker

`grading-worker/` consumes one `grade_assignment_answer_upload` job at a time from `grading_jobs` (the pgmq visibility lock makes a pool of workers parallel-safe). Per job it loads the grading context (`load_grading_job_context`: student-safe question + worker-only mark scheme + ordered image paths), fetches the answer images through the injected `imageFetcher`, grades through the injected `Grader`, then calls `complete_grading_job` to write `grade_results` + `grade_results_internal`, decrement the run's `pending_count` (gated on flipping the `worker_jobs` ledger token terminal), and — when it is the last job — release the run (submissions → `results_ready`, then `grade_results.results_released_at`, run/delivery → `completed`) and emit one `RunCompletedEvent` to `notification_events`.

```powershell
$status = pnpm exec supabase status -o json | ConvertFrom-Json
$env:SUPABASE_SERVICE_ROLE_KEY = $status.SERVICE_ROLE_KEY
$env:NEXT_PUBLIC_SUPABASE_URL = $status.API_URL
pnpm --filter apps-worker grading:once
```

Seams (Rule 1 — adapters at the boundary): the default `Grader` is `fakeGrade`; the default `imageFetcher` downloads from the `answer-images` bucket — tests inject a deterministic fake. The student answer image is passed only as `GradingContext.answer_images`, never into a prompt/text field (preserving the Block 04 prompt-injection framing). Mark-scheme text, feedback bodies, storage paths, and names never appear in any queue payload, dead-letter diagnostic, or log. A job that fails transiently is retried (5-minute visibility timeout); after 3 reads it dead-letters (`dead_letter_grading_job` records `system_failure` and still advances the run so it always completes) and a redacted diagnostic lands on `grading_jobs_dead_letters`.

**Block 36 — real-grader gating + cost instrumentation.** The grader is now selected **per job** via additive optional `GradingWorkerDeps` (`run-once.ts` wires them from env; when absent — as in the committed Block 28 tests — the path is unchanged): `isRealGradingEnabledFor(client, teacherId)` (true when `USE_REAL_GRADING=true` or the teacher's `real_grading` flag in `teacher_feature_flags` is enabled) picks `instrumentGrader(grade, …)` vs `fakeGrade`; `isGradingKillSwitchOn()` (`AI_GRADING_KILL_SWITCH=true`) routes the job to dead-letter `provider_killed` (the answer is recorded `system_failure`, the run advances). `instrumentGrader` (from `@bujhchi/grading`) writes one `ai_provider_calls` row per real call (success-path recording is best-effort — never re-grades/double-bills) and fires a cost alert above 2× the per-answer baseline. The real Vertex/Gemini `grade()` call needs credentials and is unexercised in tests.

## notification-worker — Class Diagnosis + push fanout (Blocks 30, 38)

`notification-worker/` (`pnpm --filter apps-worker notifications:once`) consumes `notification_events`. It discriminates messages: `{ event_type: 'run_held', run_id, delivery_id, run_status }` → held path; `{ run_id, delivery_id }` with no `event_type` (or `'run_completed'`) → completed path (back-compat with Block 28's emit); anything else is ignored/acked.

- **Completed (Block 30 + 38):** generates the Class Diagnosis snapshot **at most once** (`assignment_deliveries.class_diagnosis_generated_at is null` guard), then fans out sanitized pushes **on every delivery of the event** — the teacher (`batch_results_ready`, entity = delivery) and every submitting student (`assignment_feedback_ready`, entity = submission).
- **Held (Block 38):** pushes the teacher (`batch_held`, entity = run). The held event is emitted by the **processing worker** when a run is newly held (`created && held_*`), via `enqueue_run_completed_event(jsonb)` (best-effort; the hold is unaffected if emission fails).

Push delivery is a `PushSender` port (`push-sender.ts`): a recording **fake** by default, an env-gated real Expo HTTP adapter (`EXPO_PUSH_ENABLED=true`, unexercised in tests). `notify.ts` (`notifyRecipient`) does **per-recipient idempotency** (skip if a `notifications` row with the same `user_id`+`type`+`entity_id` exists — safe under pgmq at-least-once redelivery), the **service-role** `notifications` insert (`authenticated` has no INSERT on `notifications`), then a **best-effort** push (a `PushSender` throw never fails the worker message — the durable `notifications` row is the record of truth). DB read/insert failures are retryable `TRANSIENT_DB_ERROR`. Payloads are sanitized: static titles and `metadata` limited to the migration-007 allowlist keys (`type`/`target_table`/`target_id`/`secondary_target_id`) — never names, marks, feedback, or paths.

Owns (planned / future blocks):

- grading job queue preparation;
- OCR and paper parsing jobs;
- retries and dead-letter handling;
- scheduled/deadline processing.

Must not own:

- React/UI code;
- browser/mobile transport behavior;
- product rules duplicated outside domain modules.
