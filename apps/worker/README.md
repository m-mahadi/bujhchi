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

Owns (planned / future blocks):

- grading jobs;
- OCR and paper parsing jobs;
- retries and dead-letter handling;
- scheduled/deadline processing;
- notification fanout.

Must not own:

- React/UI code;
- browser/mobile transport behavior;
- product rules duplicated outside domain modules.
