# Bujhchi

Bujhchi is a Supabase-first modular monolith for teacher-led assignment grading, student feedback, credits, and later student self-practice.

Start coding in this folder:

```txt
D:\bujhchi
```

Do not start a separate project folder. This folder is the repo root.

## Where Things Are

```txt
apps/       product apps: web, mobile, worker
packages/   shared code packages
design/     product and architecture source of truth
docs/       module compasses, workflow notes, decisions, runbooks
supabase/   local config + migrations
reference/  prototypes, spikes, handoffs, past papers, old notes
```

Most coding should happen in `apps/` and `packages/`.

## Where to start (for humans and agents)

1. **`AGENTS.md`** — current block status, tool roles, validation commands.
2. **`docs/ai/block-status.md`** — full 44-block status table + schema reference.
3. **`design/99999-build-order.md`** — original block-by-block plan and conventions.
4. **`docs/ai/compass/<module>.md`** — per-module ownership, schema tables, non-obvious patterns. Read the compass for any module you're about to touch.
5. **`docs/ai/consumer-registry.yaml`** — every stable public surface and its consumers. Check before changing any API/type.

`docs/implementation/` contains older planning notes that pre-date the current block-based workflow; read for context only.

## Current Build Stance

The design docs point to this shape:

- `apps/web` - Next.js app, admin UI, and `/api/v1` route handlers.
- `apps/mobile` - Expo teacher/student app.
- `apps/worker` - background worker for grading, parsing, retries, and notifications.
- `packages/types` - early shared TypeScript types used across blocks.
- `packages/contracts` - shared Zod/API contracts and error envelopes.
- `packages/domain` - pure business rules and state transitions.
- `packages/db` - Supabase migrations, RLS tests, generated DB types, and fixtures.
- `packages/integrations` - server-only AI, payment, push, and storage adapters.
- `packages/shared` - boring utilities used by more than one package.
- `packages/ui` - shared UI only when reuse is real.

## How to code step by step

1. Read `design/99999-build-order.md`.
2. For each small block, write the Interface Contract or module note first.
3. Put product code in `apps/` and `packages/`, not in a new side folder.
4. Keep domain rules pure and dependency-light.
5. Put Supabase, provider SDKs, service-role access, and web/mobile transport details outside `packages/domain`.

## Existing material

- `design/` contains the product, architecture, schema, RLS, API, and workflow design.
- `supabase/migrations/` contains the eight migrations produced by Blocks 08–09 (identity → queues).
- `packages/grading/` is the most mature implementation module — `grade()` adapter, eval runner, 20-case eval dataset.
- `packages/db/tests/` contains the smoke tests that gate each migration block.
- `reference/prototypes/phase-1-grading-prototype/` contains the legacy grading prototype (do not edit).
- `reference/past-papers/` contains sample papers used for prototype and eval work.
- `reference/handoffs/` contains old handoff notes.

Generated dependencies, local tool state, build artifacts, APKs, and secrets are intentionally ignored by git.
