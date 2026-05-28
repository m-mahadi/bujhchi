# Module Compass

This file is the short repo map for agent-assisted work.

**Start here when entering a new session:**
- `AGENTS.md` — current block status, tool roles, validation commands
- `docs/ai/block-status.md` — full 44-block completion table + schema reference
- `docs/ai/consumer-registry.yaml` — all stable public surfaces and their consumers
- `docs/ai/compass/<module>.md` — per-module ownership, schema tables, key files, non-obvious patterns

## Apps

- `apps/web`: Next.js UI, admin/support UI, and `/api/v1` route handlers.
- `apps/mobile`: Expo teacher/student app.
- `apps/worker`: background jobs, grading dispatch, retries, notifications.

## Packages

- `packages/types`: shared compile-time types for early cross-package contracts.
- `packages/contracts`: shared request/response schemas, platform fields, error envelopes.
- `packages/domain`: pure business rules and state transitions.
- `packages/db`: migrations, RLS tests, generated DB types, and fixtures.
- `packages/integrations`: server-only adapters for AI, payments, push, and storage.
- `packages/shared`: cross-cutting utilities with no product ownership.
- `packages/ui`: shared presentation components only when reuse is real.

## Reference

- `reference/prototypes`: old prototype code and UI experiments.
- `reference/past-papers`: sample papers and mark schemes.
- `reference/spikes`: exploratory experiments.
- `reference/handoffs`: old handoff notes.

## Dependency Rule

Apps orchestrate. Packages decide. Provider SDKs and service-role clients stay out of UI and pure domain modules.
