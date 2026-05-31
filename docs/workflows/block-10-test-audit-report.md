# Block 10 - Test writer and audit report

## Process Note

The rigorous hidden-test step was not completed before the first implementation pass. This report records the repair pass:

1. Opus 4.8 produced the contract and behavioral chains before implementation.
2. Kimi audited the spec before implementation.
3. After user challenge, GLM-5.1 produced an independent behavioral test proposal from the contract.
4. Kimi audited the GLM proposal and rejected it as non-executable because it hallucinated schema names.
5. A fresh Codex subagent with no inherited Block 10 thread context produced a second independent behavioral test proposal from schema/contract facts only. It read `AGENTS.md`, `docs/ai/block-status.md`, and the Block 08/09 smoke tests, but intentionally did not read the Block 10 migrations or current RLS harness.
6. Kimi audited the fresh subagent proposal. It accepted the proposal as repo-compatible test design, corrected one expectation about `with_access_revoked`, and identified remaining fair coverage gaps.
7. Fair missing coverage from the audits was folded into `packages/db/tests/rls.mjs`.

This is not a pristine hidden-test workflow because the implementation already existed before GLM wrote tests. The final harness still uses real Supabase Auth JWT clients and exercises the accepted behavioral chains.

## GLM Proposal Verdict

Kimi rejected the GLM test file as non-executable as-is because it hallucinated repo schema details:

- `auth_user_roles.user_id` instead of `auth_user_roles.auth_user_id`
- `teachers.suspended` / `students.suspended` booleans instead of `account_status`
- `admin_users.suspended` instead of `status`
- `teacher_plans` instead of `teacher_plan_periods`
- `batches.archived` and `grade_level` instead of `status`, `name`, and `join_code`

## Salvaged Coverage

The fair GLM/subagent/Kimi coverage ideas added to the real harness:

- active teacher/student can read only their own auth role row
- safe profile updates are allowed
- system profile fields are blocked for teacher/student clients
- client-supplied `updated_at` mutations are blocked for teacher/student clients
- authenticated clients cannot write `auth_user_roles` or `admin_users`
- admin direct `admin_users` read is own-row only
- revoked admin gets no normal rows
- deleting an admin role row removes normal admin access
- active admin rows with `revoked_at` drift get no normal access
- student and suspended teacher cannot write batches
- student cannot insert non-`requested` enrollment
- teacher direct enrollment reads are owner-scoped
- RPC rejects already-active, already-rejected, and invalid-status transitions
- RPC rejects null statuses and archived-batch enrollment responses
- expired teacher cannot answer enrollment RPC
- deleting a teacher role row removes normal teacher access
- dynamically suspending an active teacher removes normal access
- direct enrollment deletes are blocked
- cross-user profile safe-field updates are blocked
- requested/rejected/removed enrollment-row visibility is separated from batch visibility
- left/removed enrollment visibility is tested, including `with_access_revoked`

## Corrected Expectation

The fresh subagent proposed hiding a `removed` enrollment row when `with_access_revoked = true`. Kimi rejected that interpretation. In Block 10, `with_access_revoked` hides student-side batch/history access through `student_is_or_was_in_batch`; the student can still read their own enrollment row. The accepted harness tests this distinction.

## Result

`packages/db/tests/rls.mjs` is the accepted Block 10 behavioral harness. The GLM and fresh subagent proposals are not committed as executable production tests.
