# RELEASE_READINESS - Block 22

**Feature:** Block 22 - publish delivery + create submission slots
**Date:** 2026-06-02
**Risk level:** **high** - multi-table publish transaction, RLS-hard-denied raw tables, mark-scheme confidentiality, idempotency, and concurrent fan-out.

**Block mode per build order:** Rigorous

**Verdict:** acceptable for Block 22 after rigorous review and local validation. The implementation publishes only through `POST /api/v1/assignments/:id/deliver` and the `teacher_deliver_assignment` RPC, keeps mark schemes out of the student snapshot, and creates `not_started` submission/answer slots atomically. It does not create processing runs, queue messages, grading jobs, storage URLs, notifications, or student read UI.

---

## CONTRACT

- [x] **Interface contract was written before implementation.**
  `docs/workflows/block-22-publish-delivery-create-submission-slots-mini-spec.md`.
- [x] **Opus planning pass completed.**
  Read-only planning agreed on SECURITY DEFINER publish, `status='published'`, object-form student snapshots, split grading snapshots, zero-enrollment publish, and idempotency.
- [x] **Kimi spec audit was clean after corrections.**
  Critical/high issues around advisory-lock namespace, fan-out count rollback, immutable question replacement, row locks, and test coverage were fixed in the mini-spec.
- [x] **GLM hidden-test proposal was requested.**
  `opencode-go/glm-5.1` produced read-only behavioral chains; no executable hidden-test harness was available locally.
- [x] **Kimi liveness review passed.**
  Missing same-key concurrency and corrupted selected-question tests were added afterward.
- [x] **Kimi safety review had no critical findings.**
  A missing authenticated student direct-RPC test was added. Minor accepted risk: an anonymous direct RPC permission failure can mention the function name because the safer posture keeps `anon` execute revoked instead of granting a wider callable surface.

## SCOPE

- [x] **Implementation stays within the mini-spec paths plus required docs.**
- [x] **No new tables or columns were added.**
  Migration 020 adds one RPC and one trigger function/trigger.
- [x] **No forbidden runtime dependencies were introduced.**
  No storage, integrations, grading runtime, worker, notification, or payment/credit code is called.
- [x] **No direct client write path to raw publish tables was added.**
  Raw table access remains denied; app callers go through the API and RPC.

## BLAST RADIUS

- [x] **Consumer registry updated.**
  New API, RPC, request parser, student snapshot, and grading snapshot surfaces are recorded.
- [x] **Module compasses updated.**
  Assignments, submissions, and classrooms describe publish-time slots, active-enrollment handling, mark-scheme split, and lock posture.
- [x] **Post-delivery assignment-question replacement gap closed.**
  Migration 020 blocks `assignment_questions` insert/delete after a delivery exists.

## OBSERVABILITY

- [x] **No sensitive data is returned by the publish API.**
  `questions_snapshot` is allowlisted to display order, question number, question text, and max marks.
- [x] **Known errors use safe public codes.**
  Route mapping keeps SQL details, mark-scheme text, constraint names, storage paths, and internal helper names out of the response envelope.
- [n/a] **Dashboards reflect this change.**
  No dashboard exists yet for publish operations.

## ROLLOUT AND ROLLBACK

- [x] **Rollout plan is a normal migration + web route deploy.**
  Existing tables are reused; no data backfill is required.
- [x] **Rollback is straightforward before use.**
  Revert migration 020 plus route/contracts/tests. After real deliveries exist, rollback must preserve or manually handle published rows, grading snapshots, submissions, and answers.
- [x] **Retry/idempotency was tested.**
  Same-key replay, same-key concurrency, different-key duplicates, different-batch publish, and zero-enrollment publish are covered.

## DATA AND PRIVACY

- [x] **Mark schemes stay worker/teacher-only.**
  `delivery_grading_snapshot` stores mark-scheme text; `POST /deliver` never returns it.
- [x] **Students receive no direct raw delivery/grading-snapshot read surface in this block.**
- [x] **No storage paths are added to snapshots or responses.**

## HIGH-RISK ONLY

- [x] **Concurrency has DB and HTTP backstops.**
  HTTP idempotency handles same-key replay/in-flight cases; the RPC uses a transaction-scoped assignment/batch advisory lock plus unique constraints and `ON CONFLICT DO NOTHING`.
- [x] **Fan-out integrity is checked before commit.**
  The RPC validates answer-slot counts for the publish-time active enrollment set and raises to roll back on mismatch.
- [x] **Local Supabase reset and visible behavioral tests passed before final validation.**
  See validation table below.

## VALIDATION

| Command | Status |
|---------|--------|
| `pnpm exec supabase db reset --workdir .` | passed |
| `pnpm db:types` | passed |
| `pnpm --filter @bujhchi/db typecheck` | passed |
| `pnpm rls:11` | passed after Supabase env vars were set |
| `pnpm --filter apps-web test` | passed |
| `pnpm --filter apps-worker test` | passed |
| `pnpm typecheck` | passed |
| `pnpm test` | passed |
| `pnpm check:docs` | passed |
| `git diff --check` | passed |

Note: `pnpm exec prettier --write ...` was attempted but this repo does not expose a Prettier binary through pnpm.
