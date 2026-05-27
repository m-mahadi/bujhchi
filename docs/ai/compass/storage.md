# storage

owner: Monir
lifecycle: planned
blast_radius_unit: signed URL access, upload ownership, and file cleanup safety
last_verified: 2026-05-27 @ 4713393

## purpose

Owns upload intent rules, storage ownership decisions, signed URL eligibility, and future orphan-cleanup policy.

## public_surface

- `packages/domain/src/storage/index.ts` currently exports no verified domain symbols.

## allowed_dependencies

- `@bujhchi/types`
- `@bujhchi/shared`

## forbidden_dependencies

- `@bujhchi/db` from pure domain code
- storage SDK clients in pure domain code
- app UI-only helpers

## key_files

- `packages/domain/src/storage/index.ts`
- `packages/domain/src/storage/README.md`
- `design/11-database-schema.md`
- `design/12-rls-design.md`

## non_obvious_patterns

- Signed URL functions should accept row IDs, not raw paths, in the target design.
- Storage metadata is durable state; byte access is always a separate authorization problem.

## common_modification_recipes

- Keep ownership/path rules explicit before wiring any real storage adapter.
- Do not let stable storage-facing contracts depend on provider-specific path trivia.
- Update the consumer registry if a stable signed URL or upload surface changes.

## what_breaks_if_wrong

Sensitive files can leak, uploads can be attributed to the wrong owner, or cleanup jobs can delete live evidence.
