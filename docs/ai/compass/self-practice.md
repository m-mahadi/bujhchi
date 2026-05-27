# self-practice

owner: Monir
lifecycle: planned
blast_radius_unit: student-private practice sessions, sharing, and recommendation safety
last_verified: 2026-05-27 @ 4713393

## purpose

Owns self-practice session setup, trial and paid continuation rules, result sharing, and private-practice visibility boundaries.

## public_surface

- `packages/domain/src/self-practice/index.ts` currently exports no verified domain symbols.

## allowed_dependencies

- `@bujhchi/types`
- `@bujhchi/shared`
- `identity` and `classrooms` rules when connected-teacher checks matter

## forbidden_dependencies

- `@bujhchi/db` from pure domain code
- `@bujhchi/integrations`
- teacher analytics internals

## key_files

- `packages/domain/src/self-practice/index.ts`
- `packages/domain/src/self-practice/README.md`
- `design/11-database-schema.md`
- `design/12-rls-design.md`

## non_obvious_patterns

- Self-practice data is private by default and must not leak into teacher assignment analytics.
- Sharing is revocable and limited to connected teachers in the target design.

## common_modification_recipes

- Read the self-practice and sharing rules before exposing any new surface.
- Keep storage paths, signed URLs, and provider details outside pure domain exports.
- Update the consumer registry when a stable share or self-practice contract changes.

## what_breaks_if_wrong

Private student work can leak, sharing can become irreversible, or teacher analytics can mix private practice with classroom facts.
