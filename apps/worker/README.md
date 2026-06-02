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

Stage 1 uses an always-ok local credit checker by default. Tests inject checker results for `ok`, `inactive_plan`, and `insufficient`. Do not deploy paid-credit processing with this default after Block 34; production must inject the real checker or keep spend at zero. This worker only queues `grade_assignment_answer_upload` jobs; it does not execute grading or write results.

Owns (planned / future blocks):

- grading job queue preparation;
- OCR and paper parsing jobs;
- retries and dead-letter handling;
- scheduled/deadline processing;
- notification fanout.

Must not own:

- React/UI code;
- browser/mobile transport behavior;
- product rules duplicated outside domain modules.
