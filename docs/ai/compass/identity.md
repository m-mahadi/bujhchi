# identity

owner: Monir
lifecycle: planned
blast_radius_unit: all auth-bound teacher, student, and admin access
last_verified: 2026-05-27 @ 4713393

## purpose

Owns account roles, profile lifecycle, suspension, and role-bootstrap decisions for teachers, students, and admins.

## public_surface

- `packages/domain/src/identity/index.ts` currently exports no verified domain symbols.

## allowed_dependencies

- `@bujhchi/types`
- `@bujhchi/shared`

## forbidden_dependencies

- `@bujhchi/db` from pure domain code
- `@bujhchi/integrations`
- app route handlers or UI components

## key_files

- `packages/domain/src/identity/index.ts`
- `packages/domain/src/identity/README.md`
- `design/11-database-schema.md`
- `design/12-rls-design.md`

## non_obvious_patterns

- V1 treats teacher and student roles as separate accounts, not a shared multi-role identity.
- Suspension must act as a kill switch across data access and signed URL issuance.

## common_modification_recipes

- Read the schema and RLS design docs before changing role or profile behavior.
- Keep role policy decisions in domain docs/types first, then wire DB/RPC details in later blocks.
- Update the consumer registry before changing any stable identity-facing contract.

## what_breaks_if_wrong

Users can lose access incorrectly, gain access they should not have, or create inconsistent teacher/student/admin state.
