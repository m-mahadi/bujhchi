# identity

owner: Monir
lifecycle: schema_complete
blast_radius_unit: all auth-bound teacher, student, and admin access
last_verified: 2026-05-28 @ block-08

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
- DB tables in `001_identity.sql` are the current stable surface for RLS (Block 10) and API (Block 13).

## allowed_dependencies

- `@bujhchi/types`
- `@bujhchi/shared`

## forbidden_dependencies

- `@bujhchi/db` from pure domain code
- `@bujhchi/integrations`
- app route handlers or UI components

## key_files

- `supabase/migrations/001_identity.sql`
- `packages/db/tests/smoke-08.mjs` (proves identity tables insert cleanly)
- `packages/domain/src/identity/index.ts`
- `design/11-database-schema.md` §1 Identity and roles
- `design/12-rls-design.md`

## non_obvious_patterns

- V1 treats teacher and student as separate accounts, not a shared multi-role identity. One `auth.users` row cannot also appear in both `teachers.auth_user_id` and `students.auth_user_id`.
- Suspension (`account_status = 'suspended'`) must act as a kill switch across data access and signed URL issuance — enforced by RLS policies in Block 10.
- `admin_users` rows must never be deleted because `admin_audit_logs.admin_user_id` is `ON DELETE RESTRICT`. Revoke by setting `status = 'revoked'` and removing the matching `auth_user_roles` row in one audited transaction.
- Profile creation (teacher/student/admin) and `auth_user_roles` insert must be one transaction. If the role-row insert fails, call `supabase.auth.admin.deleteUser(authId)` as explicit compensation (Block 13).

## common_modification_recipes

- Read the schema and RLS design docs before changing role or profile behavior.
- Keep role policy decisions in domain docs/types first, then wire DB/RPC details in later blocks.
- Update the consumer registry before changing any stable identity-facing contract.

## what_breaks_if_wrong

Users can lose access incorrectly, gain access they should not have, or create inconsistent teacher/student/admin state.
