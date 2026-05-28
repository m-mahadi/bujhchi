# Start Here

Use `D:\bujhchi` as the repo root.

## For agents entering a new session

Read these four files first, in order:

1. **`AGENTS.md`** — current block status, tool roles, repo shape, validation commands.
2. **`docs/ai/block-status.md`** — full 44-block status table + schema reference (which migration creates which table).
3. **`docs/ai/module-compass.md`** — short repo map.
4. **`docs/ai/compass/<module>.md`** — per-module compass for whichever module you're about to touch.

Then dig into specifics:

- `design/99999-build-order.md` — the original block-by-block plan, API conventions, DB conventions, workflow rules.
- `design/13-system-architecture.md` and `design/14-api-service-architecture.md` — system shape and API contracts.
- `docs/workflows/block-XX-*-mini-spec.md` — the spec for the block you're working on (if it exists).
- `docs/ai/consumer-registry.yaml` — every stable public surface and its consumers.

## Repo shape

```txt
apps/
  web/        Next.js — API route handlers, admin UI
  mobile/     Expo — teacher and student app
  worker/     long-running background worker
packages/
  types/      shared TS contracts (Block 01)
  contracts/  Zod request/response schemas (planned)
  domain/     pure business rules — module per concern
  db/         migrations, generated types, smoke tests
  integrations/ server-only adapters (planned)
  shared/     small utilities (e.g. request-id helpers)
  ui/         shared UI components (planned)
  grading/    real AI grading adapter + evals (Blocks 02–06)
supabase/     local config + migrations 001–008
docs/         compasses, workflows, decisions, runbooks
design/       product, architecture, schema, RLS, workflows
reference/    prototypes, past papers, handoffs — read-only
```

## Coding rules in one screen

- One block per session; don't widen into the next.
- pnpm only; never `npm install`.
- snake_case in SQL and JSON; kebab-case in URLs.
- Shared TS types live only in `@bujhchi/types`. DB row types live only in `@bujhchi/db`.
- Apps orchestrate. Packages decide. Provider SDKs and service-role clients stay out of UI and pure domain code.
- Don't edit `reference/` unless the user explicitly says "mine the prototype."
- Don't commit unless the user explicitly asks.

## Note on older planning material

`docs/implementation/` contains earlier planning that pre-dates the block-based workflow. Read for historical context; do not treat its build sequence as current. The current source of truth is `design/99999-build-order.md` plus `docs/ai/block-status.md`.
