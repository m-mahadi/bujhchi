# Block 11/12 Test Audit Report

Date: 2026-05-31

## Pre-Code Audit

Kimi reviewed the Block 11/12 test plan before implementation. The accepted corrections were:

- do not build future sanitized result/delivery RPCs in Block 11
- test raw table denial for current schema behavior
- keep Pattern B sanitized-surface tests deferred/skipped until those surfaces exist
- add `idempotency_keys` denial coverage
- cover historical enrollment visibility and expired-teacher behavior
- make push token policy explicit as direct owner-scoped client state
- add append-only/unauthorized mutation coverage for credit transactions and payment tables
- include seed/fake files in package typechecking

## Post-Code Adversarial Review

OpenCode Kimi reviewed the implemented Block 11/12 work and found no blockers.

Claude Opus 4.8 was then run in two smaller passes:

- Block 11 review found one P1: the RLS suites were not wired into CI and CI exported only `SUPABASE_SERVICE_ROLE_KEY`. Fixed by adding `SUPABASE_ANON_KEY`, `pnpm rls:10`, `pnpm rls:11`, `pnpm smoke:12`, and `pnpm db:seed` to `.github/workflows/ci.yml`.
- Block 11 review also flagged P2 invariant coverage and `answer_uploads` diagnostic column exposure. Fixed by expanding service-role negative tests and limiting authenticated `answer_uploads` grants to safe metadata columns.
- Block 12 review found one P1: the Grader contract had fake-only deterministic behavior baked into the shared harness. Fixed by moving deterministic/exact-output assertions to fake-specific tests and keeping the shared harness to adapter invariants.
- Block 12 review also flagged seed helper active-plan ambiguity, duplicate-code retry fragility, compensation cleanup, and credit checker parameterization. Fixed with `seedTeacherPlanPeriod()`, `23505` retry handling, dependent-row compensation cleanup, and parameterized credit-checker contract options.
- Final Block 12 re-audit flagged missing fixture rows needed by downstream worker/credit flows. Fixed by having `seedDelivery()` create `delivery_grading_snapshot` and `seedTeacherPlanPeriod()` create a matching included `credit_lots` row.

## Implemented Test Surface

- `packages/db/tests/rls-11.mjs`
- `packages/db/tests/seeds.ts`
- `packages/grading/tests/contracts/grader-contract.ts`
- `packages/grading/tests/contracts/credit-checker-contract.ts`
- `packages/grading/tests/fake.test.ts`
- `packages/grading/tests/fake-credit.test.ts`
- `packages/domain/tests/index.test.ts`

## Local Results

Green on 2026-05-31:

- `pnpm exec supabase db reset --workdir .`
- `pnpm rls:10`
- `pnpm rls:11`
- `pnpm smoke:08`
- `pnpm smoke:09`
- `pnpm smoke:12`
- `pnpm db:seed`
- `pnpm db:types`
- `pnpm check:docs`
- `pnpm typecheck`
- `pnpm test`
- `pnpm test:grading`
- CI workflow now runs `rls:10`, `rls:11`, `smoke:12`, and `db:seed` against local Supabase with both anon and service-role keys.

## Residual Risk

Block 11 protects raw base tables. It intentionally does not prove future sanitized read surfaces for student result screens, teacher result screens, class diagnosis, or evidence signed URLs. Those must be tested in the blocks that introduce them.
