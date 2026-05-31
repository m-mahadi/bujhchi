# Block 12 — Seed Fixtures And Hermetic Fakes

Date: 2026-05-31

Mode: Lean block executed with rigorous verification because it follows Block 11 RLS.

## Outcome

Block 12 adds repeatable database seed helpers and deterministic grading/credit fakes for Stage 1 worker development.

## Seed Helpers

Public entrypoint: `packages/db/seeds/index.ts`

Implemented helpers:

- `seedTeacher()`
- `seedStudent()`
- `seedBatch(teacherId)`
- `seedEnrollment(batchId, studentId)`
- `seedAssignment(teacherId)`
- `seedDelivery(assignmentId, batchId)`
- `seedSubmission(deliveryId, studentId)`
- `seedTeacherPlanPeriod(teacherId)`

The helpers:

- create real Supabase Auth users for teachers/students
- return auth tokens for RLS-aware tests
- generate unique emails and join codes per call
- use service-role writes for fixture setup
- create assignment, delivery, delivery grading snapshot, submission, answer upload, and answer image rows with owner columns matching Block 11 triggers
- expose `seedTeacherPlanPeriod()` separately so tests can opt into active-plan teacher RLS; it also creates a matching included `credit_lots` row, while `seedTeacher()` itself only creates identity/profile/auth token state

`pnpm db:seed` creates one teacher with an active plan and included credits, one batch, one assignment delivery with a grading snapshot, and three enrolled students with one submission each.

## Fakes

Public entrypoint: `packages/grading/src/index.ts`

- `fakeGrade`: deterministic `Grader`
  - invalid or non-positive `question_max_marks` -> `system_failure`
  - no answer images -> `blank`
  - otherwise -> `graded` with `floor(max_marks * 0.7)`
  - does not mutate the input context or buffers
  - performs no random/time/provider/DB work
- `alwaysOkCreditChecker`: deterministic `CreditChecker`
  - always resolves to `'ok'`

## Contract Tests

Reusable harnesses:

- `packages/grading/tests/contracts/grader-contract.ts`
- `packages/grading/tests/contracts/credit-checker-contract.ts`

Blocks 34 and 36 must run these same harnesses against the real credit checker and real grader. Universal adapter contracts live in `tests/contracts/`; fake-only behavior such as deterministic exact 70% scoring stays in fake-specific tests. If a real adapter cannot pass the universal contract, the contract or implementation must be updated before shipping.

## Validation

- `pnpm smoke:12`
- `pnpm db:seed`
- `pnpm test:grading`
- `pnpm typecheck`
