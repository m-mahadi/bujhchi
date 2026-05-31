# Block 10 - RLS identity/classroom contract

## Mode

Rigorous. This block touches RLS, auth-bound identity rows, classroom ownership, and security-definer database functions.

## Scope

Block 10 adds:

- RLS helper functions in the non-exposed `private` schema.
- RLS policies for `auth_user_roles`, `teachers`, `students`, `admin_users`, `batches`, and `enrollments`.
- A controlled teacher RPC for accepting/rejecting requested enrollments.
- A local RLS harness using real Supabase Auth JWTs.

Block 10 does not add assignment, submission, payment, storage, signed URL, or sanitized result RLS. Those belong to Block 11+.

## Files

- `supabase/migrations/009_rls_identity.sql`
- `supabase/migrations/010_rls_classroom.sql`
- `packages/db/tests/rls.mjs`
- `docs/release-readiness/block-10.md`

The original build-order row named `008_rls_identity.sql` and `009_rls_classroom.sql`, but `008_queue.sql` already exists from Block 09. The accepted filenames are `009_*` and `010_*`.

## Public Surface

### Private helpers

- `private.current_teacher_id() returns uuid`
- `private.current_student_id() returns uuid`
- `private.current_active_auth_uid() returns uuid`
- `private.auth_user_has_role(p_role text) returns boolean`
- `private.is_admin() returns boolean`
- `private.teacher_has_active_plan(p_teacher_id uuid) returns boolean`
- `private.teacher_owns_batch(p_batch_id uuid) returns boolean`
- `private.student_is_or_was_in_batch(p_student_id uuid, p_batch_id uuid) returns boolean`
- `private.batch_is_active(p_batch_id uuid) returns boolean`

All helpers are `SECURITY DEFINER`, use `SET search_path = ''`, fully qualify table references, and return null/false for suspended, revoked, role-drifted, or unrelated users.

### RPC

`public.teacher_set_enrollment_status(p_enrollment_id uuid, p_status text) returns public.enrollments`

Allowed `p_status` values:

- `active`
- `rejected`

The RPC requires an active teacher profile, an active teacher plan, ownership of an active batch, and an enrollment currently in `requested` status.

It intentionally does not create late-join submission slots. Block 18 owns backfill with delivery locking.

## Policy Intent

### Identity

- Active teachers read their own `teachers` row only.
- Active students read their own `students` row only.
- Active admins read support data in `auth_user_roles`, `teachers`, and `students` only while `admin_users.status = 'active'`, `admin_users.revoked_at is null`, and a matching `auth_user_roles(role='admin')` row exist.
- Active admins read their own `admin_users` row directly; cross-admin listing remains a later Pattern B support surface.
- Suspended teachers/students and revoked admins receive no normal user-facing rows.
- Authenticated clients cannot write `auth_user_roles` or `admin_users`.
- Teacher/student profile updates can change safe profile fields only; system fields, including `updated_at`, are service-only.
- Profile rows require matching `auth_user_roles` rows.

### Classroom

- Teachers read their own batches and enrollments.
- Expired-plan teachers retain read access to their own batch/enrollment metadata but cannot create/update batches or answer enrollments.
- Students read their own enrollments and batches for accepted relationships.
- Requested/rejected-only enrollments do not make a batch visible to a student.
- Students can insert only their own `requested` enrollment for an active batch.
- No direct authenticated `UPDATE` exists on `enrollments`; status changes use `teacher_set_enrollment_status`.

## Behavioral Chains

1. Teacher A selects `teachers` and sees Teacher A, not Teacher B.
2. Student A selects `teachers` and receives zero rows.
3. Active admin selects support tables and sees cross-tenant support rows.
4. Suspended teacher/student select every scoped table and receive zero rows.
5. Teacher A selects `batches` and sees Teacher A batches, not Teacher B batches.
6. Student A sees an active accepted batch but not an unrelated batch or a merely requested batch.
7. Student A inserts a requested enrollment for self; inserting for another student or an archived batch is blocked.
8. Expired teacher reads own batch metadata but cannot create or update batches.
9. Direct enrollment update is blocked for teacher and student clients.
10. Non-owning teacher cannot answer an enrollment; owning teacher can activate a requested enrollment; the student then sees the accepted batch.
11. Removing a teacher or admin `auth_user_roles` row removes normal access even if the profile row remains active.
12. Teacher/student clients cannot mutate profile system fields such as `account_status`, `has_used_trial`, or `updated_at`.
13. Null or unsupported RPC statuses and archived-batch enrollment responses are blocked.

## Failure Taxonomy

| Code | Behavior |
|------|----------|
| `RLS_IDENTITY_LEAK` | A teacher/student/admin can read an identity row outside the policy intent. |
| `RLS_SUSPENSION_BYPASS` | Suspended teacher/student receives normal rows. |
| `RLS_PLAN_BYPASS` | Expired teacher performs an active-plan write. |
| `RLS_CROSS_BATCH_LEAK` | Teacher or student sees another classroom boundary. |
| `RLS_DIRECT_ENROLLMENT_UPDATE` | Authenticated direct `UPDATE` changes an enrollment. |
| `RLS_RPC_OWNER_BYPASS` | Non-owning teacher answers an enrollment. |
| `RLS_ROLE_DRIFT` | Profile rows exist without matching `auth_user_roles` rows. |

## Validation

Run after migrations are applied to the local Supabase stack:

```powershell
pnpm exec supabase db reset --workdir .
$status = pnpm exec supabase status -o json | ConvertFrom-Json
$env:SUPABASE_SERVICE_ROLE_KEY = $status.SERVICE_ROLE_KEY
$env:SUPABASE_ANON_KEY = $status.ANON_KEY
node packages/db/tests/rls.mjs
node packages/db/tests/smoke-08.mjs
node packages/db/tests/smoke-09.mjs
pnpm db:types
pnpm check:docs
pnpm --filter @bujhchi/db typecheck
pnpm typecheck
pnpm test:grading
```
