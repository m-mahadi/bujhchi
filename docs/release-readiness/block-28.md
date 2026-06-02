# RELEASE_READINESS - Block 28

**Feature:** Block 28 - grading dispatch worker + release-when-done
**Date:** 2026-06-02
**Risk level:** **high** - grading result persistence, multi-worker release race, RLS-sensitive result visibility, a forward-fix to a committed RPC, and a new schema migration.

**Block mode per build order:** Rigorous

**Verdict:** validated locally and accepted for commit. The implementation persists grading results, releases runs atomically, and emits `RunCompletedEvent`. It performs no real AI call (Stage 1 `fakeGrade`), no credit/payment writes, and adds no new authenticated read surface.

---

## CONTRACT

- [x] **Interface contract was written before implementation began.**
  `docs/workflows/block-28-grading-dispatch-worker-contract.md` (Claude Opus).
- [x] **Claude Opus planning pass completed.**
  Resolved the "one transaction" vs. network-I/O tension (write path is the atomic unit), the `max_marks > 0` vs. `system_failure` conflict, the injected image-fetch adapter, dead-letter decrement, and release ordering vs. the 004 invariant.
- [x] **OpenCode Kimi spec audit locked the contract after corrections.**
  3 CRITICAL + 3 MAJOR + 10 MINOR findings resolved: R-C1 (ledger-gated decrement), R-C2 (no student/teacher `grade_results` policy — would leak `teacher_feedback`; committed Block 11 design is canonical), R-C3/R5 (zero-upload release forward-fix — founder decision), plus graded_at, dead-letter decrement, worker_jobs lookup, SNAPSHOT_QUESTION_NOT_FOUND, rounding, and the release UPDATE guard.
- [x] **OpenCode Kimi post-implementation contract review (Pass 1 — liveness) passed.**
  Verdict CLEAN, no CRITICAL. One MINOR (dead `randomUUID` import) fixed; two MINOR (absent-`job_type` tolerance, `not_actionable` success-form of the stale-job drop) accepted as behavior-correct.
- [x] **OpenCode Kimi safety review (Pass 2 — failure modes / STRIDE-AI) completed; 1 CRITICAL found and fixed.**
  CRITICAL R-S1: non-retryable pre-completion failures (`INVALID_GRADE_OUTCOME`, `SNAPSHOT_QUESTION_NOT_FOUND`) were acked without decrementing `pending_count`, stranding the run. Fixed by force-dead-lettering non-retryable job-level failures in `run-once.ts` (`requiresForcedDeadLetter`), proven by a new test. MINORs R-S2 (NaN confidence → null), R-S3 (no raw error text on crash), R-S5 (feedback capped at 8000 chars) also fixed. Remaining MINOR/OBSERVATION items accepted (see OPEN RISKS).

## SCOPE

- [x] **GradingWorker consumes one `GradingJobPayload` at a time from `pgmq:grading_jobs`.**
- [x] **`Grader` and `imageFetcher` are injected seams (default `fakeGrade` + `answer-images` download).**
- [x] **One `grade_results` + `grade_results_internal` per gradable answer; none for `system_failure`.**
- [x] **Atomic last-job release: submissions → `results_ready`, `grade_results.results_released_at`, run/delivery → `completed`.**
- [x] **Exactly one `RunCompletedEvent` per released run, emitted after commit.**
- [x] **No real AI call (Block 36), no credit/payment write (Block 34), no class diagnosis (Block 30), no notification fanout (Block 38), no web/mobile/API change.**
- [x] **No new RLS policy; `grade_results` stays admin-only, `grade_results_internal` service-role only.**

## BLAST RADIUS

- [x] **Consumer registry updated** — new RPCs, `grading_jobs_dead_letters`, `RunCompletedEvent`, grading-worker run-once, and the `start_batch_processing_run` forward-fix note.
- [x] **Module compasses updated** — `grading`, `submissions`, `assignments`, `notifications` (`last_verified: 2026-06-02 @ block-28`).
- [x] **Worker and DB package READMEs updated.**
- [x] **Generated DB types regenerated after migration (`pnpm db:types`).**
- [x] **Producers/consumers:** consumes `pgmq:grading_jobs` (Block 27 producer); produces `pgmq:notification_events` (Block 30/38 consumers, both unbuilt — no live consumer breaks); writes `grade_results`/`grade_results_internal` (Block 29/31 read surfaces, unbuilt). `RunCompletedEvent` added additively to `@bujhchi/types`.

## DATA AND PRIVACY

- [x] **Grading context read happens server-side** (`load_grading_job_context`); mark-scheme text reaches only the in-memory `GradingContext`.
- [x] **No mark scheme, `student_feedback`/`teacher_feedback` body, storage path, signed URL, or name** appears on any queue payload, the `grading_jobs_dead_letters` diagnostic (ids + stable code only), the `RunCompletedEvent` (ids only), or worker logs.
- [x] **`raw_model_output`, `confidence_score`, `prompt_version`, `model_id`** live only in `grade_results_internal` (no authenticated policy). `rls:11` confirms raw `grade_results` stays denied to students/teachers even after release.

## ROLLOUT AND ROLLBACK

- [x] **Rollout:** additive migration `024_grading_worker.sql`; no destructive DDL. The grading worker is run-once (`grading:once`), not yet a daemon.
- [x] **Rollback:** re-applying through `023` restores the prior `start_batch_processing_run` (the only CREATE OR REPLACE); the new RPCs/queue are unused if the worker isn't run. Safe because no consumer of the new surfaces is live yet.
- [x] **Schema change is backward-compatible during rollout** (new functions/queue; one function body replaced with a superset behavior).

## HIGH-RISK ONLY

- [x] **Exactly-once release** — run-row `FOR UPDATE` + `WHERE pending_count > 0` decrement; ledger-gated so redelivery never double-counts. Tested: "keeps results unreleased until the final job, then releases all at once" and "idempotent when redelivered".
- [x] **No stranded run** — a poisoned job dead-letters and still decrements/releases. Tested: "dead-letters a poisoned answer and still completes the run".
- [x] **Release invariant honored** — submissions reach `results_ready` before `grade_results.results_released_at`; the 004 trigger is never tripped.
- [x] **Stage 1 grading is the deterministic `fakeGrade`** — no provider call, no network, no tool use; the answer image is untrusted data passed only as `answer_images`.

## VALIDATION

| Command | Status |
|---------|--------|
| `pnpm exec supabase db reset --workdir .` | passed (024 applies clean) |
| `pnpm db:types` | passed |
| `pnpm --filter @bujhchi/db typecheck` | passed |
| `pnpm --filter apps-worker typecheck` | passed |
| `pnpm --filter apps-worker test` | passed (30/30; 8 grading-worker tests) with Supabase env exported |
| `pnpm typecheck` | passed |
| `pnpm test` | passed (apps-web 113/113, worker 28/28, etc.) with Supabase env exported |
| `pnpm test:grading` | passed (47/47) |
| `pnpm rls:11` | passed with Supabase env exported |
| `pnpm check:docs` | passed |
| `git diff --check` | passed |

## OPEN RISKS

- **Event loss on crash between run commit and event enqueue.** `complete_grading_job` returns `run_completed=false` for an already-completed run, so a redelivering worker will not re-emit the `RunCompletedEvent`. Harmless now (Block 30/38 consumers unbuilt); Block 38 should add a passive recovery sweep (runs `completed` with no notification record) or a `notification_events` dedupe key.
- **Real grading is not wired.** Stage 1 uses `fakeGrade`; `prompt_version`/`model_id` are placeholder constants. Block 36 injects the real `grade()` and must run the shared Grader contract suite, and Block 37 supplies real prompt versions.
- **`grading_jobs_dead_letters` is a queue only** — no operator UI, retention consumer, or cleanup job yet.
- **Concurrency proven by construction + single-process tests**, not a true multi-process load test; the run-row lock serializes completions, but a volume/load test is deferred to launch-readiness (Block 40).
- **`grading:once` is run-once.** A daemon/scheduler (ops/cron) is future work; do not assume continuous draining in production yet.
