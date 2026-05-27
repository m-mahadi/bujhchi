# grading

owner: Monir
lifecycle: planned
blast_radius_unit: grading correctness and teacher-visible feedback
last_verified: 2026-05-27 @ 4713393

## purpose

Owns grading-specific rules, prompt-governance decisions, result semantics, and future grading-domain exports.

## public_surface

- `packages/domain/src/grading/index.ts` currently exports no verified domain symbols.
- `packages/grading/src/index.ts` is the current runtime grading package surface for prompt and grading adapter work.

## allowed_dependencies

- `@bujhchi/types`
- `@bujhchi/shared`

## forbidden_dependencies

- `@bujhchi/db`
- `@bujhchi/integrations` from pure domain code
- app UI code

## key_files

- `packages/domain/src/grading/index.ts`
- `packages/domain/src/grading/README.md`
- `packages/grading/src/index.ts`
- `packages/grading/src/grade.ts`
- `packages/grading/src/prompt.ts`

## non_obvious_patterns

- The grading runtime already lives in `packages/grading`; the domain module is still a placeholder.
- Prompt and eval work can move faster than the eventual domain surface, so keep shared contracts explicit.

## common_modification_recipes

- Update this compass before widening the grading public surface.
- Export only from `src/index.ts`; do not make other packages import internal files directly.
- If a public grading type changes, update `docs/ai/consumer-registry.yaml`.

## what_breaks_if_wrong

Teacher feedback, marks, and downstream grading automation drift from the intended contract.
