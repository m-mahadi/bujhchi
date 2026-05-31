# RELEASE_READINESS - Block 10

**Feature:** Block 10 - RLS harness + identity/classroom policies
**Date:** 2026-05-31
**Risk level:** high - RLS, auth-bound identity rows, classroom ownership, and security-definer RPCs.

**Block mode per build order:** Red / Rigorous.

**Verdict:** acceptable pending final founder approval. Identity and classroom RLS is implemented and validated locally. Assignment/submission/payment/storage RLS remains intentionally deferred to Block 11.

## CONTRACT

- [x] **Interface Contract was reviewed and frozen before implementation began.**
  Contract: `docs/workflows/block-10-rls-identity-classroom-contract.md`.
- [x] **SPEC_AUDIT_REPORT.md is clean.**
  OpenCode Kimi audited the normalized spec. Critical findings were fixed before implementation: migration numbering, `teacher_has_active_plan(status='active')`, and profile-role consistency.
- [x] **CONTRACT_REVIEW.md is clean.**
  OpenCode Kimi final pass reported no blockers and no new risks after hardening. Earlier non-blocking gaps were fixed: admin role/revocation drift, null RPC status, archived-batch RPC response, teacher enrollment reads, and historical student enrollment-row visibility.
- [x] **SAFETY_REVIEW.md is clean.**
  Completed after implementation with no unresolved critical findings.
- [ ] **All hidden tests pass.**
  Not clean as a strict hidden-test gate because the independent test-writing happened after implementation. Repair pass documented in `docs/workflows/block-10-test-audit-report.md`: GLM produced a bad proposal, a fresh contextless Codex subagent produced a repo-compatible proposal, Kimi audited both, and fair missing coverage was folded into the accepted visible harness.
- [x] **Existing test suite passes.**
  Targeted required suites pass. Full `pnpm test` is blocked by the pre-existing `@bujhchi/domain` no-test-file Vitest script.

## SCOPE

- [x] **Implementation touches only files listed in `codex_scope`.**
  SQL migrations, RLS harness, generated DB types, workflow/status docs, compass files, consumer registry, package scripts, and DB README.
- [x] **No forbidden dependencies were accessed.**
  SQL and local DB test harness only.
- [x] **No undocumented public APIs were added.**
  New helpers/RPC are listed in `docs/ai/consumer-registry.yaml` and the identity/classrooms compasses.

## BLAST RADIUS

- [x] **Consumer Registry was checked. Affected consumers:**
  Future Block 13 auth APIs, Block 16/17 classroom APIs, Block 18 backfill worker, and `packages/db/tests/rls.mjs`.
- [x] **Every affected consumer still passes its behavioral chain tests.**
  Existing smoke tests pass; future consumers are not built yet.
- [x] **Module Compass files affected by this change are updated.**
  `identity` and `classrooms` moved to `rls_complete`, verified on 2026-05-31.

## OBSERVABILITY

- [x] **Logs for this change contain a correlation ID.**
  No runtime app logs are introduced. Existing queue/job correlation ID behavior is unchanged.
- [x] **No sensitive data appears in logs.**
  RLS test output prints only step names. No names, emails, payment payloads, storage paths, or mark schemes are logged.
- [n/a] **Relevant dashboards reflect this change.**
  No dashboards exist yet.

## ROLLOUT AND ROLLBACK

- [x] **Rollout plan in Interface Contract is achievable.**
  Migrations apply from a clean local reset through `010_rls_classroom.sql`.
- [ ] **Rollback has been tested or is demonstrably safe.**
  Not tested. No production data/users exist. Rollback remains restore-from-backup, owned by Block 40 before launch.
- [x] **For schema changes: migration is backward-compatible during rollout window.**
  Adds RLS policies/functions/triggers and grants. No table drops or destructive data migrations.
- [n/a] **For payment/credit changes: idempotency has been tested with duplicate events.**
  No payment/credit behavior changed.

## DATA AND PRIVACY

- [x] **No new data is collected beyond what the Interface Contract declares.**
  No new tables or columns.
- [x] **Data classification is consistent with the Interface Contract.**
  Teachers/students get owner-scoped rows only; admins get support reads; anonymous users get no scoped rows.
- [x] **Auth and authorization checks are present at every entry point.**
  Table access goes through RLS; enrollment accept/reject goes through `teacher_set_enrollment_status()`.

## HIGH-RISK ONLY

- [n/a] **Load test or volume estimate confirms the change is survivable at expected traffic.**
  RLS helper volume estimates are deferred until API list/read endpoints exist.
- [n/a] **Feature flag or kill switch is configured and tested.**
  RLS is foundational schema behavior; no runtime flag.
- [ ] **Runbook exists for the most likely failure mode.**
  No dedicated RLS lockout runbook yet. Block 40 should add restore/rollback and "RLS policy denies expected users" runbooks before beta.

## Validation evidence

- `pnpm exec supabase db reset --workdir .` - PASS
- `node packages/db/tests/rls.mjs` - PASS, 24 behavioral steps
- `node packages/db/tests/smoke-08.mjs` - PASS
- `node packages/db/tests/smoke-09.mjs` - PASS
- `pnpm db:types` - PASS
- `pnpm check:docs` - PASS
- `pnpm --filter @bujhchi/db typecheck` - PASS
- `pnpm typecheck` - PASS
- `pnpm test:grading` - PASS, 34 tests
- `pnpm test` - FAILS on pre-existing `@bujhchi/domain` no-test-file Vitest configuration
