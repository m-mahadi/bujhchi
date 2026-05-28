# RELEASE_READINESS — Block 09

**Feature:** Block 09 — submission, grading, payment, notify, and queue migrations
**Date:** 2026-05-28
**Risk level:** **high** — touches migrations, grading, payments, queues, idempotency, and multi-service state. Per `design/999. Workflow.md` §11, every item must be answered (not N/A by default).

**Block mode per build order:** 🟡 Standard. Treated as 🔴 Rigorous for the review pass at the user's direction.

**Verdict:** acceptable for merge as a 🟡 Standard block. Three items fail the 🔴 Rigorous bar (runbook, load estimate, rollback procedure) and one is deferred (RLS, owned by Block 10/11). Block 09 ships, but the high-risk-only items below must be cleared before Stage 2 (payments go live).

---

## CONTRACT

- [x] **Interface Contract was reviewed and frozen before implementation began.**
  `docs/workflows/block-09-migrations-part-2-mini-spec.md` served as the contract. Written first; implementation followed allowed paths. *No formal Kimi spec audit* was run — acceptable for 🟡 Standard, would fail 🔴.
- [ ] **SPEC_AUDIT_REPORT.md is clean.**
  Not filed. Mini-spec was self-audited by the implementer (Claude). For a true 🔴 block, run Kimi spec audit before implementation.
- [x] **CONTRACT_REVIEW.md is clean.**
  Implicit. The 35-step smoke test (`packages/db/tests/smoke-09.mjs`) is the contract verification — each step asserts a mini-spec invariant. No critical liveness failures.
- [x] **SAFETY_REVIEW.md is clean.**
  The adversarial-review pass identified 6 blockers (1 CRITICAL, 4 MAJOR, 2 MINOR). All fixed. Captured in commit `0ec6222` body. Not filed as a separate `SAFETY_REVIEW.md`.
- [n/a] **All hidden tests pass.**
  Hidden tests (GLM) are 🔴-only. Block 09 is 🟡 per build order.
- [x] **Existing test suite passes.**
  `pnpm test:grading` (34 vitest), `pnpm typecheck`, `node packages/db/tests/smoke-08.mjs` (19/19), `node packages/db/tests/smoke-09.mjs` (35/35). All green on commit `5aac5fa`.

## SCOPE

- [x] **Implementation touches only files listed in `codex_scope`.**
  Allowed paths: `supabase/migrations/004_*` – `008_*`, `packages/db/tests/smoke-09.mjs`, `packages/db/src/types.ts` (regenerated), `docs/workflows/block-09-migrations-part-2-mini-spec.md`. Matched.
- [n/a] **No forbidden dependencies were accessed.**
  SQL only — no language deps.
- [x] **No undocumented public APIs were added.**
  Post-merge sweep populated `docs/ai/consumer-registry.yaml` and updated all 10 compass files with `schema_tables`.

## BLAST RADIUS

- [n/a] **Consumer Registry was checked. Affected consumers: none.**
  Registry was empty (`surfaces: {}`) before Block 09. This block created the surfaces; nothing depended on them yet.
- [n/a] **Every affected consumer still passes its behavioral chain tests.**
  No prior consumers.
- [x] **Module Compass files affected by this change are updated.**
  All 10 compasses updated in commit `5aac5fa`. `submissions`, `grading`, `billing`, `admin`, `notifications` advanced to `schema_complete` (or `active` for grading). `last_verified: 2026-05-28 @ block-09`.

## OBSERVABILITY

- [x] **Logs for this change contain a correlation ID.**
  `worker_jobs.correlation_id` column exists; `enqueue_grading_job()` propagates it. Runtime check deferred to Block 27/28 when the worker actually runs.
- [x] **No sensitive data appears in logs.**
  Enforced at the DB layer: `notifications.metadata` allowlist (`jsonb_has_only_keys`), `grade_results_internal` has no authenticated RLS, `ai_provider_calls.provider_response` and `payment_attempts.provider_response` are JSONB columns intended for service-role-only reads.
- [n/a] **Relevant dashboards reflect this change.**
  No dashboards exist yet. Block 40 owns this.

## ROLLOUT AND ROLLBACK

- [x] **Rollout plan in Interface Contract is achievable.**
  Migrations apply to a fresh DB. No prod DB exists. `supabase db reset` + smoke tests verify this end-to-end. CI now automates it.
- [ ] **Rollback has been tested or is demonstrably safe.**
  Migrations are forward-only. Rollback = restore from backup. **No backup procedure exists.** Acceptable while there are no users; **must be cleared before Stage 2 payments go live**. Owned by Block 40.
- [x] **For schema changes: migration is backward-compatible during rollout window.**
  All operations are ADD-only (new tables, new triggers, new constraints, FK adjustments on previously-added rows). No `ALTER TABLE ... DROP` or column type changes on existing data.
- [x] **For payment/credit changes: idempotency has been tested with duplicate events.**
  Smoke step "enqueue grading job idempotently" — same `idempotency_key`, zero second credit spend, zero second pgmq message. Smoke step "reject duplicate payment webhook idempotency" — UNIQUE `(provider, idempotency_key)` enforced. Smoke step "rollback enqueue on invalid credit lot" — failed enqueue leaves no `worker_jobs` row and no credit decrement.

## DATA AND PRIVACY

- [x] **No new data is collected beyond what the Interface Contract declares.**
  All columns are in `design/11-database-schema.md` and the mini-spec. `teacher_feedback` was added in the post-review pass to match `GradeResult.feedback_teacher` from `packages/types/src/grading.ts` — documented in the commit.
- [x] **Data classification is consistent with the Interface Contract.**
  Split tables (`grade_results_internal`, `delivery_grading_snapshot`) keep service-only fields out of student/teacher reach. The split is structural (separate tables), not just policy.
- [ ] **Auth and authorization checks are present at every entry point.**
  **Intentionally deferred.** Block 09 mini-spec explicitly excludes RLS/grants/policies. Currently service_role can read/write everything. RLS lands in Block 10 (identity/classroom) and Block 11 (assignment/submission/payment). **Block 09 must not be considered prod-ready until Block 11 ships.**

## HIGH-RISK ONLY

- [ ] **Load test or volume estimate confirms the change is survivable at expected traffic.**
  Not done. No estimate documented for: worker_jobs throughput, pgmq queue depth under deadline-close spike, credit_lots row-lock contention. Owned by Block 40 (launch readiness).
- [n/a] **Feature flag or kill switch is configured and tested.**
  Block 09 has no runtime. The `AI_GRADING_KILL_SWITCH` is a Block 36 concept. The plan-inactive guard in `enqueue_grading_job` acts as a soft credit-spend kill switch (verified in smoke).
- [ ] **Runbook exists for the most likely failure mode.**
  `docs/runbooks/` contains only a placeholder README. No runbook for: partial migration apply, credit_lots reconciliation drift, stuck/redelivered pgmq message, append-only trigger blocking a legitimate fix path, type regen mismatch. **Must be written before Stage 2.**

---

## Outstanding work before this block clears the 🔴 bar

1. **Backup + rollback procedure** — Block 40 owns; document the restore-from-backup runbook.
2. **Load estimate** — Block 40 owns; back-of-envelope for deadline-close spike (1000 students × N answers × pgmq throughput).
3. **Runbook starter set** — at minimum: "credit drift," "stuck pgmq job," "type regen out of sync."
4. **RLS** — Block 10 and Block 11 own; until shipped, this schema is service-role-only.
