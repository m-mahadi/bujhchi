# Block 01 - Core Shared Types

## Scope

Create `@bujhchi/types` as the shared compile-time type package for the early grading prototype and later platform modules.

This block defines only TypeScript types and interfaces. It does not define database schema, API request/response contracts, runtime validation, provider adapters, or business rules.

## Files

```txt
packages/types/
  package.json
  tsconfig.json
  README.md
  src/
    index.ts
    grading.ts
    events.ts
    teacher.ts
    student.ts
    batch.ts
    enrollment.ts
    assignment.ts
    delivery.ts
    submission.ts
    answer_upload.ts
    payment.ts
    credit_lot.ts
```

## Design Choices

- IDs are plain `string` values for now.
- Timestamps are ISO-like `string` values for now.
- Statuses are plain `string` values on thin entity interfaces until later state-machine blocks lock exact unions.
- `OutcomeType`, `GradeResult`, `GradingContext`, and `Grader` match the Block 01 grading contract exactly.
- `raw_model_output` stays internal and must not be used directly in client-facing response types.
- The package uses named type/interface exports only.

## Acceptance Checks

- `npx tsc -p packages/types/tsconfig.json --noEmit` passes.
- `npm run typecheck` passes at the repo root.
- `@bujhchi/types` exports `GradingContext`, `GradeResult`, `Grader`, and `CreditChecker`.
- There is no Zod, Supabase, provider SDK, class, enum, or runtime helper in `packages/types`.

## Risks / Non-goals

- Do not turn these into database models.
- Do not add validation here.
- Do not overfit payment or assignment fields before later blocks.
- Do not expose `raw_model_output` through client API contracts.
