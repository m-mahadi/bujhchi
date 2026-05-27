# submissions

owner: Monir
lifecycle: planned
blast_radius_unit: student work intake, locking, grading visibility, and evidence state
last_verified: 2026-05-27 @ 4713393

## purpose

Owns submission lifecycle, answer upload state, reopen rules, deadline locking, and result-release visibility.

## public_surface

- `packages/domain/src/submissions/index.ts` currently exports no verified domain symbols.

## allowed_dependencies

- `@bujhchi/types`
- `@bujhchi/shared`
- `assignments` and `classrooms` domain rules when delivery or enrollment state matters

## forbidden_dependencies

- `@bujhchi/db` from pure domain code
- `@bujhchi/integrations`
- storage SDK calls in domain logic

## key_files

- `packages/domain/src/submissions/index.ts`
- `packages/domain/src/submissions/README.md`
- `design/11-database-schema.md`
- `design/12-rls-design.md`

## non_obvious_patterns

- Student visibility is anchored by submission rows and release markers, not only by current enrollment state.
- Blank answers, unreadable answers, and system failures have different downstream consequences.

## common_modification_recipes

- Read the deadline and release rules before changing submission status logic.
- Keep upload metadata and signed URL behavior out of pure domain code.
- Update the consumer registry when any stable submission-facing surface changes.

## what_breaks_if_wrong

Students can lose work, see unreleased results, or trigger inconsistent grading and release transitions.
