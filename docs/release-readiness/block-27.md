# RELEASE_READINESS - Block 27

**Feature:** Block 27 - processing worker with adapters
**Date:** 2026-06-02
**Risk level:** **high** - delivery/submission state transitions, transactional run creation, queue idempotency, and future credit-spend seam.

**Block mode per build order:** Rigorous

**Verdict:** validated locally; pending human acceptance/commit. The implementation is intentionally scoped to ProcessingWorker start/hold/queue behavior and does not execute grading or release results.

---

## CONTRACT

- [x] **Interface contract was written before implementation.**
  `docs/workflows/block-27-processing-worker-contract.md`.
- [x] **Claude Opus planning pass completed.**
  The contract resolved transactionality through a new DB RPC, per-answer job enqueue, zero-upload completion, held-run behavior, and idempotency.
- [x] **OpenCode Kimi spec audit locked the contract after corrections.**
  Corrections included existing answer-upload columns, positional `CreditChecker`, run counters, schema-valid `job_type`, optional event metadata, and the Block 26 60s grace guard.
- [x] **GLM hidden-test coverage assessment completed.**
  Initial gaps led to added visible tests for multi-submission fanout, stale/current upload filtering, missing delivery, invalid delivery status, payload redaction/no grading side effects, and concurrent duplicate starts. Reassessment returned `HIDDEN_COVERAGE_ACCEPTABLE`; residual gap is only an end-to-end dead-letter queue-write test for a thin RPC wrapper.
- [x] **OpenCode Kimi post-implementation contract review passed.**
- [x] **OpenCode Kimi safety review passed.**
  Medium follow-up fixed in this block: RPC errors now use stable Block 27 SQLSTATEs for worker classification, and `closed_at IS NULL` is classified as `DELIVERY_NOT_CLOSED`.

## SCOPE

- [x] **ProcessingWorker consumes `DeliveryClosedEvent`.**
- [x] **Run start is atomic in `start_batch_processing_run()`.**
- [x] **Duplicate delivery events return the existing run and enqueue no duplicate jobs.**
- [x] **Held outcomes enqueue no grading jobs.**
- [x] **Zero-upload deliveries complete without jobs.**
- [x] **Block 28 grading execution is absent.**
- [x] **Block 34 real credit lot selection is absent.**

## BLAST RADIUS

- [x] **Consumer registry updated.**
- [x] **Module compasses updated.**
- [x] **Worker and DB package READMEs updated.**
- [x] **Generated DB types updated after migration.**

## DATA AND PRIVACY

- [x] **Queue payload is minimal.**
  Grading jobs carry `run_id`, `submission_answer_id`, `answer_upload_id`, `correlation_id`, plus `worker_job_id`/`job_type` from `enqueue_grading_job()`.
- [x] **No mark scheme, prompt, storage path, signed URL, teacher/student name, or classroom name is placed on `pgmq:grading_jobs`.**
- [x] **Dead-letter payloads are compact diagnostics for worker operators.**

## HIGH-RISK ONLY

- [x] **Block 26 late-finalize grace is preserved.**
  Worker and RPC both refuse processing while `closed_at + 60 seconds > now()`.
- [x] **Submission locking is centralized.**
  `submitted` submissions are locked only after processing is allowed; held runs leave them submitted.
- [x] **Block 28 pending-count contract is preserved.**
  Processing runs set `pending_count` to the uploaded-answer job count.
- [x] **Stage 1 credit spend is zero.**
  `p_credit_spend_per_answer = 0`, `p_credit_lot_id = null`.

## VALIDATION

| Command | Status |
|---------|--------|
| `pnpm exec supabase db reset --workdir .` | passed |
| `pnpm db:types` | passed |
| `pnpm --filter apps-worker typecheck` | passed |
| `pnpm --filter apps-worker test` | passed with Supabase env exported |
| `pnpm --filter @bujhchi/db typecheck` | passed |
| `pnpm typecheck` | passed |
| `pnpm test` | passed with Supabase env exported |
| `pnpm test:grading` | passed |
| `pnpm rls:11` | passed with Supabase env exported |
| `pnpm check:docs` | passed |
| `git diff --check` | passed |

## OPEN RISKS

- Real paid credit selection remains Block 34. Block 27 preserves the RPC parameters but does not choose credit lots.
- The worker's advisory answer count happens before the RPC transaction. This is harmless with Stage 1 zero-spend, but Block 34 must decide whether real credit checking moves inside the RPC transaction or whether a changed count should intentionally roll back to a held run.
- `processing_worker_dead_letters` is a PGMQ queue only; no operator UI, retention consumer, cleanup job, or full E2E queue-write test exists yet.
- `processing:once` defaults to a Stage 1 always-ok checker. Production deployment before Block 34 must inject a real checker or keep spend at zero.
- Block 28 must consume `pgmq:grading_jobs` and decrement `pending_count` atomically before release.
