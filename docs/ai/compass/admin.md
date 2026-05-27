# admin

owner: Monir
lifecycle: planned
blast_radius_unit: support repair flows, audit integrity, and high-risk manual actions
last_verified: 2026-05-27 @ 4713393

## purpose

Owns admin/support action eligibility, repair workflows, manual grants, refunds, and audit-facing mutation rules.

## public_surface

- `packages/domain/src/admin/index.ts` currently exports no verified domain symbols.

## allowed_dependencies

- `@bujhchi/types`
- `@bujhchi/shared`
- other domain modules only through explicit stable contracts

## forbidden_dependencies

- `@bujhchi/db` from pure domain code
- provider SDK calls in domain logic
- app UI internals

## key_files

- `packages/domain/src/admin/index.ts`
- `packages/domain/src/admin/README.md`
- `design/11-database-schema.md`
- `design/12-rls-design.md`

## non_obvious_patterns

- Admin reads may be broad in V1, but high-risk reads and mutations still need auditable paths.
- Manual repairs should not bypass invariant or audit expectations just because they use elevated access.

## common_modification_recipes

- Treat admin changes as high-risk even when they are operationally small.
- Keep audited mutation rules explicit and separate from normal user flows.
- Update the consumer registry for any stable admin-only public surface.

## what_breaks_if_wrong

Support tools can silently mutate critical state, bypass audit expectations, or expose restricted evidence and payment data.
