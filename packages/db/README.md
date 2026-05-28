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

The full schema reference and per-table compass live at `docs/ai/block-status.md` and `docs/ai/compass/<module>.md`.

## Smoke tests

- `tests/smoke-08.mjs` — Block 08 (identity + classroom + assignment).
- `tests/smoke-09.mjs` — Block 09 (35 steps covering append-only guards, atomic enqueue, results-released invariant, etc).

Run with: `$env:SUPABASE_SERVICE_ROLE_KEY = (pnpm exec supabase status -o json | ConvertFrom-Json).SERVICE_ROLE_KEY; node packages/db/tests/smoke-09.mjs`

## Notes

- `pnpm migrate` applies pending local migrations; it is not destructive. Use `db reset` for full re-apply.
- `pnpm db:types` includes the `auth` schema so code can reference `auth.users`.
- RLS policies are NOT in the current migrations — those land in Block 10/11.
