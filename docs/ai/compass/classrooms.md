# classrooms

owner: Monir
lifecycle: planned
blast_radius_unit: batch membership, join flows, and teacher-student classroom boundaries
last_verified: 2026-05-27 @ 4713393

## purpose

Owns batches, enrollments, join-code behavior, and classroom relationship rules between teachers and students.

## public_surface

- `packages/domain/src/classrooms/index.ts` currently exports no verified domain symbols.

## allowed_dependencies

- `@bujhchi/types`
- `@bujhchi/shared`
- `identity` domain rules when relationship checks require active teacher/student state

## forbidden_dependencies

- `@bujhchi/db` from pure domain code
- `@bujhchi/integrations`
- grading runtime internals

## key_files

- `packages/domain/src/classrooms/index.ts`
- `packages/domain/src/classrooms/README.md`
- `design/11-database-schema.md`
- `design/12-rls-design.md`

## non_obvious_patterns

- Historical classroom relationships matter for teacher visibility and self-practice sharing later.
- Enrollment transitions are RPC/service controlled in the target design, not arbitrary row edits.

## common_modification_recipes

- Read enrollment status rules before changing join or removal behavior.
- Keep classroom public surfaces thin and explicit.
- Update the consumer registry if any stable classroom export or API lane changes.

## what_breaks_if_wrong

Students can join the wrong batch, lose legitimate historical visibility, or leak data across teacher boundaries.
