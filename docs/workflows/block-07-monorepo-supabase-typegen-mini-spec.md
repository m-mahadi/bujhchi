# Block 07 - Monorepo + Supabase Local + Typegen

Status: implemented (local Supabase migrate/typegen blocked on Docker in CI agent environment).

## Context

Base repo state for this block:

- Latest commit is `b7288c1` (`Refine Block 06 grading prompt`).
- The monorepo shell already exists: `apps/web`, `apps/mobile`, `apps/worker`, `packages/db`, `packages/contracts`, `packages/shared`, `packages/types`, `packages/grading`, plus `packages/domain`, `packages/integrations`, and `packages/ui`.
- `docs/ai/consumer-registry.yaml` already exists, but only as a minimal placeholder.
- `docs/ai/module-compass.md` already exists as a repo map, but `docs/ai/compass/` does not yet contain per-module compass files.
- `packages/db` exists, but has only a placeholder `src/index.ts` and no local Supabase config, no migration workflow, no typegen workflow, and no generated `src/types.ts`.
- `packages/shared` exists, but does not yet define request-id / correlation-id conventions.
- The repo currently has an `npm` lockfile, but Block 07's target developer commands are all `pnpm` commands.

Block 07 should only add the missing monorepo foundation pieces needed before real schema and RLS work begin in Blocks 08-11.

## Goal

Create the narrow Block 07 foundation that makes the existing monorepo ready for local Supabase work and future schema evolution:

- local Supabase config and a documented migration workflow;
- a documented and scriptable DB type generation path into `packages/db/src/types.ts`;
- bootstrap-safe `@bujhchi/db` exports so other packages can import DB types before Blocks 08-09 land real tables;
- initial module compass files under `docs/ai/compass/`;
- a sane empty `docs/ai/consumer-registry.yaml` shape;
- shared request-id / correlation-id conventions for future web and worker flows;
- root/package scripts so the DB workflow and Block 06 grading tests run from the monorepo.

## Non-goals

- No product schema tables beyond the minimum needed to bootstrap the Supabase local workflow.
- No RLS policies or RLS tests yet; Block 10 owns the first real RLS harness.
- No teacher/student/auth API work, payment work, billing logic, or UI implementation.
- No expansion of `packages/contracts`, `packages/domain`, or app code beyond what is required for shared request-id conventions and script wiring.
- No broad migration authoring for Blocks 08-09 in this block.

## Allowed Paths

- `docs/workflows/block-07-monorepo-supabase-typegen-mini-spec.md`
- `docs/ai/consumer-registry.yaml`
- `docs/ai/compass/**`
- `package.json`
- `package-lock.json`
- `pnpm-lock.yaml`
- `pnpm-workspace.yaml`
- `packages/db/**`
- `packages/shared/**`
- `supabase/**`

Do not edit product UI, auth flows, billing flows, assignment/submission logic, or grading prompt logic for this block.

## Implementation Requirements

### 1. Keep the existing monorepo; add only the missing workspace tooling

- Do not recreate existing apps/packages.
- Standardize the repo on `pnpm` for Block 07.
- Add only the workspace and script pieces needed so `pnpm install` and the required root `pnpm` commands operate cleanly at repo root.
- Root scripts must expose the Block 07 DB workflow and a grading-test entrypoint.
- If `package-lock.json` is still present, remove it as part of the pnpm standardization rather than trying to support both lockfile systems.

### 2. Add local Supabase bootstrap config and workflow

- Add a `supabase/` directory with local config created for this repo.
- Include a migrations directory even if Block 07 does not introduce the real product schema yet.
- Leave `supabase/migrations/` empty at Block 07 completion; Block 08 owns the first real product migration files.
- Document the local workflow around:
  - starting local Supabase;
  - applying/resetting migrations locally;
  - generating DB types from the local schema.
- The intended repo state is that `pnpm migrate` works on a clean checkout where Docker and the local Supabase stack are available.
- If local execution cannot be completed in this environment, document the exact blocker in validation output, but do not weaken the target command contract in the repo itself.

### 3. Add DB type generation into `packages/db/src/types.ts`

- `packages/db/src/types.ts` must exist after this block.
- It must be safe for other packages to import before Blocks 08-09 add the real schema.
- Preferred shape:
  - `pnpm db:types` or equivalent root script generates or overwrites `packages/db/src/types.ts` from the local Supabase schema.
  - `packages/db/src/index.ts` re-exports the DB types.
- `packages/db/src/types.ts` must always export a stable `Database` type or interface, even when the local product schema is effectively empty.
- If the local schema is still effectively empty at Block 07 time, a placeholder-safe bootstrap file is acceptable, as long as the file clearly states that later blocks will replace it with real generated types.
- `packages/types` remains the home for hand-authored cross-package TypeScript types. `packages/db/src/types.ts` is only for Supabase schema types, and other packages must import DB schema types from `@bujhchi/db`, not from `@bujhchi/types`.
- A failed typegen run must not modify the checked-in source file. The script must:
  - write to a temporary file first;
  - check the Supabase CLI exit code;
  - overwrite `packages/db/src/types.ts` only on success;
  - exit non-zero with a clear failure reason otherwise.

### 4. Add shared request-id / correlation-id conventions

- Add a small `@bujhchi/shared` export for request correlation.
- Lock the convention now:
  - HTTP responses surface `X-Request-Id`;
  - the same value is stored as `correlation_id` in job/log contexts unless a later block explicitly introduces a separate causation model;
  - helper names and docs must make this mapping obvious.
- The public surface should be exact and small:
  - `REQUEST_ID_HEADER`
  - `generateRequestId()`
  - `createRequestContext(...)`
  - `getRequestIdFromHeaders(...)`
- Doc comments or README text must explicitly map `X-Request-Id` to downstream `correlation_id`.
- Keep this boring and dependency-free. No logger framework, no tracing SDK, no runtime network code.

### 5. Create initial Module Compass files

- Create `docs/ai/compass/` and one file each for:
  - `grading`
  - `identity`
  - `classrooms`
  - `assignments`
  - `submissions`
  - `billing`
  - `self-practice`
  - `notifications`
  - `admin`
  - `storage`
- Use Markdown files at `docs/ai/compass/<module>.md`.
- Each compass should be a small operational doc, not a product spec.
- Each compass must include the core fields expected by `design/999. Workflow.md`:
  - `owner`
  - `lifecycle`
  - `blast_radius_unit`
  - `purpose`
  - `public_surface`
  - `allowed_dependencies`
  - `forbidden_dependencies`
  - `key_files`
  - `non_obvious_patterns`
  - `common_modification_recipes`
  - `what_breaks_if_wrong`
  - `last_verified`
- For this bootstrap block, `lifecycle: planned` is allowed even though the later workflow doc mainly discusses active modules.
- `last_verified` should use today's date and the current base commit reference.

### 6. Normalize the Consumer Registry

- Replace the current placeholder-only shape with one explicit empty initial shape that future blocks can append to without ambiguity.
- Use the `surfaces: {}` top-level shape from `design/999. Workflow.md`.
- Keep it empty if there are no stable public surfaces to register yet.
- The file should explain how a future surface key maps to `consumers` and `fields_used`.

### 7. Preserve Block 06 grading execution inside the monorepo

- After dependency install, the grading package tests must still run from the monorepo.
- Do not change grading prompt behavior or grading test expectations in this block.

## Acceptance

- Block 07 mini-spec exists under `docs/workflows/`.
- The repo still uses the existing monorepo skeleton; no duplicate app/package scaffolds were created.
- `supabase/` local config exists and the migration/typegen path is documented.
- `packages/db/src/types.ts` exists and is either genuinely generated from local schema or a clearly documented placeholder-safe bootstrap file.
- `packages/db/src/index.ts` exports the DB types entrypoint.
- `docs/ai/compass/` contains the required initial compass files.
- `docs/ai/consumer-registry.yaml` exists in the chosen empty registry shape.
- `@bujhchi/shared` exports request-id / correlation-id conventions.
- Root/package scripts exist for migrate/typegen/test flow.
- Block 06 grading tests still run inside the monorepo after install.
- No broad product/UI/payment/auth work was added.

## Validation Commands

Required target commands:

- `pnpm install`
- `pnpm migrate`
- `pnpm db:types`
- `pnpm --filter @bujhchi/grading test`

These exact `pnpm` commands are the success contract for the repo state after Block 07. Local environment blockers may prevent full validation in this session, but the scripts and workspace wiring must target these commands directly rather than relying on permanent fallbacks.

## Known Blockers To Record If Encountered

- Supabase CLI unavailable.
- Docker unavailable or local Supabase services cannot start.
- Type generation cannot run because the local DB stack is unavailable.
- Any `pnpm` workspace issue that prevents the target commands from resolving package binaries correctly.

If any blocker occurs, capture the exact command and terminal error in the final handoff.
