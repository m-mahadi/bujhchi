# Backup & Restore Drill

**Status:** procedure ready; first real drill is owed on a provisioned staging
environment before live paid usage. This is a **blocking gate for live payments**, not a
post-launch cleanup item (`design/10` §"Quality gates for July 23, 2026", last bullet;
`design/13` §"Before paid launch").

## Why this is blocking

Bujhchi's financial ledgers (`credit_transactions`, `payment_refunds`) and the audit trail
(`admin_audit_logs`) are append-only and authoritative. If the production Postgres is lost
or corrupted, a *tested* restore path is the only thing standing between an incident and
permanent loss of money/credit state. We must prove the restore works **before** real money
moves through the system, not discover it doesn't during an outage.

## What to back up

The single source of truth is the Supabase Postgres database (Auth, app tables, RLS,
RPCs, queues/PGMQ). Supabase Storage buckets (`answer-images`,
`assignment-question-papers`, `assignment-mark-schemes`) hold answer/material objects.

| Asset | Backup mechanism | Cadence target |
|---|---|---|
| Postgres (all schemas) | Supabase automated daily backups + PITR (paid tier) | daily + PITR |
| Storage objects | Supabase Storage backup / bucket replication | daily |
| Migrations | git (`supabase/migrations/`) — already version-controlled | per commit |
| Secrets | deployment secret manager (NOT in backups) | — |

## Drill procedure (run on staging)

1. **Seed known state.** On staging, run `pnpm db:seed` to create a teacher with active
   credits, a batch, a delivery with a grading snapshot, and enrolled students with
   submissions. Record a few invariant facts: teacher credit balance, one `credit_lots`
   row's `remaining`, one `admin_audit_logs` entry count.
2. **Take a backup.** Trigger an on-demand backup (or note the latest automated backup +
   PITR timestamp) from the Supabase dashboard.
3. **Mutate after the backup.** Run a grant/refund (admin endpoints, Block 35) and a
   processing run so the ledger and run state advance past the backup point. Record the new
   balances.
4. **Restore.** Restore the database from the backup (or PITR to the timestamp in step 2)
   into a fresh staging project / branch.
5. **Verify integrity.** On the restored DB:
   - `pnpm db:types` produces no schema diff;
   - `pnpm rls:11` passes (policies intact);
   - the seeded invariant facts from step 1 match exactly;
   - the post-backup mutations from step 3 are correctly **absent** (proves the restore
     point, not a no-op);
   - append-only triggers still reject UPDATE/DELETE on `credit_transactions`,
     `payment_refunds`, `admin_audit_logs`.
6. **Storage restore check.** Confirm a seeded `answer-images` object is fetchable via a
   freshly minted signed URL after restore.
7. **Record results** in `launch-readiness.md` Gate R with the backup ID, restore
   timestamp, RTO/RPO observed, and links/screenshots.

## Targets (proposed, confirm before July 23)

- **RPO** (max data loss): ≤ 24h via daily backup; ≤ 5 min if PITR is enabled before live
  payments.
- **RTO** (time to restore): ≤ 1h on staging-sized data.

## Owed before sign-off

- A live execution of steps 1–7 on a real staging Supabase project (PITR tier).
- Confirmation that Storage backup/replication is actually enabled, not assumed.
