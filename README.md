# Bujhchi

Bujhchi is a Supabase-first modular monolith for teacher-led assignment grading, student feedback, credits, and later student self-practice.

Use this folder as the repo root:

```txt
D:\bujhchi
```

Do not start a separate project folder.

## Where Things Are

```txt
apps/       product apps: web, mobile, worker
packages/   shared code packages
design/     product and architecture source of truth
docs/       module compasses, workflow notes, decisions, runbooks
ui/         realized design system — tokens*.css + per-screen mockups (source of truth for UI work; see ui/README.md)
supabase/   local config + migrations
reference/  prototypes, spikes, handoffs, past papers, old notes
```

Most coding should happen in `apps/` and `packages/`.

## Where To Start

1. `AGENTS.md` - current block status, tool roles, validation commands.
2. `docs/ai/block-status.md` - full 44-block status table and schema reference.
3. `design/99999-build-order.md` - block-by-block plan and conventions.
4. `docs/ai/compass/<module>.md` - per-module ownership, schema tables, non-obvious patterns.
5. `docs/ai/consumer-registry.yaml` - stable public surfaces and consumers.
6. `docs/workflows/cursor-handoff-blocks-14-18.md` - current Cursor prompt pack for Blocks 14-18.
7. `ui/` - for any `ui` / `logic+ui` block: the realized design system (mockups + tokens). Read the matching `ui/screens-*.jsx` and build against `ui/tokens.css`. This is the visual source of truth; `design/08-visual-direction-notes.md` is only the intent. See `ui/README.md`.

`docs/implementation/` contains older planning notes that pre-date the current block workflow. Read for context only.

## Current Build Stance

Block completion status is **not duplicated here** — it drifts. The canonical sources are:

- `docs/ai/block-status.md` — which of the 44 blocks are committed (✅), validated-but-uncommitted (🏁), or next (➡️).
- `AGENTS.md` → "Current state" — the detailed per-block log with commit hashes.

The design docs point to this shape:

- `apps/web` - Next.js UI, admin/support UI, and `/api/v1` route handlers.
- `apps/mobile` - Expo teacher/student app.
- `apps/worker` - background jobs, grading dispatch, retries, and notifications.
- `packages/types` - early shared TypeScript types used across blocks.
- `packages/contracts` - shared request/response schemas and API contracts.
- `packages/domain` - pure business rules and state transitions.
- `packages/db` - Supabase migrations, RLS tests, generated DB types, and fixtures.
- `packages/integrations` - server-only AI, payment, push, and storage adapters.
- `packages/shared` - small utilities used by more than one package.
- `packages/ui` - shared UI only when reuse is real.
- `packages/grading` - real AI grading adapter, eval runner, fakes, and contract tests.

## Existing Material

- `design/` contains the product, architecture, schema, RLS, API, and workflow design.
- `supabase/migrations/` contains the SQL migrations; `packages/db/README.md` has the current numbered list.
- `packages/db/tests/` contains smoke, RLS, and seed tests that gate migration and fixture blocks.
- `reference/prototypes/phase-1-grading-prototype/` contains the legacy grading prototype. Do not edit it unless explicitly asked.
- `reference/past-papers/` contains sample papers used for prototype and eval work.
- `reference/handoffs/` contains old handoff notes.

## Coding Rules

1. Read `AGENTS.md` first.
2. Work one block at a time unless Monir explicitly says otherwise.
3. Use pnpm only. Do not introduce `package-lock.json`.
4. Put product code in `apps/` and `packages/`, not in a side folder.
5. Keep domain rules pure and dependency-light.
6. Keep Supabase, provider SDKs, service-role access, and web/mobile transport details outside `packages/domain`.
7. Do not edit `reference/` unless explicitly mining old prototype behavior.
8. Do not commit unless explicitly asked.

Generated dependencies, local tool state, build artifacts, APKs, and secrets are intentionally ignored by git.
