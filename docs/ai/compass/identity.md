# identity

owner: Monir
lifecycle: login_web_and_mobile_complete
blast_radius_unit: all auth-bound teacher, student, and admin access
last_verified: 2026-06-01 @ block-15

## purpose

Owns account roles, profile lifecycle, suspension, and role-bootstrap decisions for teachers, students, and admins.

## schema_tables

All in `supabase/migrations/001_identity.sql`:

| Table | Purpose |
|-------|---------|
| `auth_user_roles` | Maps one Supabase auth identity to one V1 role (`teacher`, `student`, `admin`) |
| `teachers` | Teacher profile — `account_status` (`active`/`suspended`), denormalised `email` |
| `students` | Student profile — `account_status`, `has_used_trial` (AUG-15) |
| `admin_users` | Internal operator accounts — `status` (`active`/`revoked`), `revoked_at` |

Key constraints:
- `UNIQUE (auth_user_id)` on all three profile tables (one auth identity → one profile)
- `auth_user_roles.role` CHECK (`teacher`, `student`, `admin`)
- No cross-table FK between teachers and students — the same `auth.users.id` must not appear in both

## public_surface

- `packages/domain/src/identity/index.ts` — no verified domain symbols yet (placeholder).
- DB tables in `001_identity.sql` plus RLS helpers/policies in `009_rls_identity.sql` are the current stable surface for API Block 13.
- `private.current_teacher_id()`, `private.current_student_id()`, `private.current_active_auth_uid()`, `private.auth_user_has_role(text)`, `private.is_admin()`, and `private.teacher_has_active_plan(uuid)` are stable database helpers for RLS/RPC predicates.
- `public.create_signup_identity(auth_user_id, role, full_name, email)` is the service-role-only Block 13 RPC for atomic role/profile creation after Supabase Auth signup.
- `POST /api/v1/auth/teacher/signup`, `POST /api/v1/auth/student/signup`, and `POST /api/v1/auth/password-reset` are the current public identity API surfaces.
- Web session pages: `/login`, `/forgot-password`, `/signup/*`, `/teacher/home`, `/student/home`, `logoutAction` (Block 14). Session uses `@supabase/ssr` cookie bridge; role resolution reads `auth_user_roles` with the user JWT.
- Mobile session (Block 15): Expo login screen, SecureStore-backed Supabase session via `@supabase/supabase-js`, `getAccessToken()` for Bearer headers on later mobile API calls; role resolution mirrors web `resolveAppRole`.

## allowed_dependencies

- `@bujhchi/types`
- `@bujhchi/shared`

## forbidden_dependencies

- `@bujhchi/db` from pure domain code
- `@bujhchi/integrations`
- app route handlers or UI components

## key_files

- `supabase/migrations/001_identity.sql`
- `supabase/migrations/009_rls_identity.sql`
- `supabase/migrations/014_signup_identity_rpc.sql`
- `apps/web/src/lib/auth/signup.ts`
- `apps/web/src/lib/auth/role.ts`
- `apps/web/src/lib/supabase/server.ts`
- `apps/web/src/app/login/page.tsx`
- `apps/web/src/app/teacher/home/page.tsx`
- `apps/web/src/app/api/v1/auth/teacher/signup/route.ts`
- `apps/web/src/app/api/v1/auth/student/signup/route.ts`
- `packages/db/tests/rls.mjs`
- `apps/web/tests/auth-signup.test.ts`
- `apps/web/tests/auth-login.test.ts`
- `apps/mobile/src/lib/auth/session.ts`
- `apps/mobile/src/lib/auth/role.ts`
- `apps/mobile/src/lib/supabase/client.ts`
- `apps/mobile/src/screens/LoginScreen.tsx`
- `packages/db/tests/smoke-08.mjs` (proves identity tables insert cleanly)
- `packages/domain/src/identity/index.ts`
- `design/11-database-schema.md` §1 Identity and roles
- `design/12-rls-design.md`

## non_obvious_patterns

- V1 treats teacher and student as separate accounts, not a shared multi-role identity. One `auth.users` row cannot also appear in both `teachers.auth_user_id` and `students.auth_user_id`.
- Suspension (`account_status = 'suspended'`) must act as a kill switch across data access and signed URL issuance — enforced by RLS policies in Block 10.
- Identity helper functions must be `SECURITY DEFINER` with `SET search_path = ''`. Do not `FORCE ROW LEVEL SECURITY` on identity self-policy tables without re-auditing helper recursion.
- Teacher/student/admin profile rows require a matching `auth_user_roles` row. Block 10 adds DB triggers so service-role mistakes fail closed, and admin RLS helpers also require the admin role row and `revoked_at is null` at read time.
- Client profile updates cannot mutate system fields, including `updated_at`; service-role flows own timestamps and lifecycle fields.
- `admin_users` rows must never be deleted because `admin_audit_logs.admin_user_id` is `ON DELETE RESTRICT`. Revoke by setting `status = 'revoked'` and removing the matching `auth_user_roles` row in one audited transaction.
- Profile creation (teacher/student/admin) and `auth_user_roles` insert must be one transaction. If the role-row insert fails, call `supabase.auth.admin.deleteUser(authId)` as explicit compensation (Block 13).
- Public signup uses anonymous Supabase `signUp()` so email confirmation is Supabase-owned, then calls the service-role-only `create_signup_identity()` RPC. The API never returns Auth tokens.
- Signup compensation deletes profile rows, then role rows, then Auth users because `auth_user_roles.auth_user_id` is `ON DELETE RESTRICT`.

## common_modification_recipes

- Read the schema and RLS design docs before changing role or profile behavior.
- Keep role policy decisions in domain docs/types first, then wire DB/RPC details in later blocks.
- Update the consumer registry before changing any stable identity-facing contract.

## what_breaks_if_wrong

Users can lose access incorrectly, gain access they should not have, or create inconsistent teacher/student/admin state.
