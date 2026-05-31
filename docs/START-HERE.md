# Start Here

Use `D:\bujhchi` as the repo root.

## For Agents Entering A New Session

Read these files first:

1. `AGENTS.md` - current block status, tool roles, repo shape, validation commands.
2. `docs/ai/block-status.md` - full 44-block status table and schema reference.
3. `docs/ai/module-compass.md` - short repo map.
4. `docs/ai/compass/<module>.md` - per-module compass for whichever module you are about to touch.
5. `docs/ai/consumer-registry.yaml` - stable public surfaces and their consumers.

For the current Cursor run, also read:

- `docs/workflows/cursor-handoff-blocks-14-18.md` - prompt pack for Blocks 14-18.
- `design/99999-build-order.md` - block-by-block plan, API conventions, DB conventions, workflow rules.
- `design/13-system-architecture.md` and `design/14-api-service-architecture.md` - system shape and API contracts.
- `docs/workflows/block-XX-*-mini-spec.md` - the spec for the block you are working on, if it exists.

## Current State

- Blocks 01-09 are committed.
- Blocks 10-13 are complete locally but not committed.
- Local migrations currently run `001` through `014`.
- Block 14 is next.
- Blocks 14-18 are prepared for Cursor: Opus plans first, Composer 2.5 implements, Kimi reviews Standard blocks.

## Repo Shape

```txt
apps/
  web/        Next.js - API route handlers and web UI
  mobile/     Expo - teacher and student app
  worker/     long-running background worker
packages/
  types/      shared TS contracts
  contracts/  request/response schemas and API contracts
  domain/     pure business rules
  db/         migrations, generated types, smoke/RLS/seed tests
  integrations/ server-only adapters
  shared/     small shared utilities
  ui/         shared UI components when reuse is real
  grading/    grading adapter, evals, fakes, contract tests
supabase/     local config + migrations 001-014 locally
docs/         compasses, workflows, decisions, runbooks
design/       product, architecture, schema, RLS, workflows
reference/    prototypes, past papers, handoffs - read-only unless requested
```

## Coding Rules

- One block per session; do not widen into the next.
- pnpm only; never `npm install`.
- snake_case in SQL and JSON; kebab-case in URLs.
- Shared TS types live only in `@bujhchi/types`.
- DB row types live only in `@bujhchi/db`.
- Apps orchestrate. Packages decide.
- Provider SDKs and service-role clients stay out of UI and pure domain code.
- Do not edit `reference/` unless the user explicitly says to mine the prototype.
- Do not commit unless the user explicitly asks.

## Older Planning Material

`docs/implementation/` contains earlier planning that pre-dates the block-based workflow. Read for historical context only. The current source of truth is `AGENTS.md`, `docs/ai/block-status.md`, and `design/99999-build-order.md`.
