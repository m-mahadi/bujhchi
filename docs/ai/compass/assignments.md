# assignments

owner: Monir
lifecycle: planned
blast_radius_unit: assignment authoring, publishing, and delivery snapshots
last_verified: 2026-05-27 @ 4713393

## purpose

Owns reusable assignment content, delivery rules, frozen snapshots, deadlines, and assignment processing state transitions.

## public_surface

- `packages/domain/src/assignments/index.ts` currently exports no verified domain symbols.

## allowed_dependencies

- `@bujhchi/types`
- `@bujhchi/shared`
- `classrooms` domain rules for batch-scoped delivery decisions

## forbidden_dependencies

- `@bujhchi/db` from pure domain code
- `@bujhchi/integrations`
- direct UI imports

## key_files

- `packages/domain/src/assignments/index.ts`
- `packages/domain/src/assignments/README.md`
- `design/11-database-schema.md`
- `design/12-rls-design.md`

## non_obvious_patterns

- Assignment content is separate from delivery; published snapshots must not drift with later edits.
- Class diagnosis is a delivery snapshot, not reusable assignment metadata.

## common_modification_recipes

- Check delivery snapshot rules before changing assignment editing behavior.
- Keep assignment public surfaces separate from storage and grading adapters.
- Update the consumer registry when stable delivery or assignment exports change.

## what_breaks_if_wrong

Teachers can publish the wrong content, deliveries can mutate after release, or downstream grading context becomes inconsistent.
