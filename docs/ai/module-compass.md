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

## Design & UI

- `design/`: product + architecture source of truth (product definition, scope, roles, journeys, domain model, state machines, RLS, schema, workflows). `design/08-visual-direction-notes.md` is the directional "why / feeling" for the UI.
- `ui/`: the **realized design system** — `tokens*.css` plus per-screen mockups (`screens-*.jsx`). Source of truth for what screens look like. Read the matching mockup before building any `ui` block; implement against `ui/tokens.css` (mirrored by `apps/web/src/app/globals.css` and `apps/mobile/src/theme/tokens.ts`). See `ui/README.md`. (`ui/uploads/*.md` are tool-ingested copies of `design/*.md` — not authoritative.)

## Reference

- `reference/prototypes`: old prototype code and UI experiments.
- `reference/past-papers`: sample papers and mark schemes.
- `reference/spikes`: exploratory experiments.
- `reference/handoffs`: old handoff notes.

## Dependency Rule

Apps orchestrate. Packages decide. Provider SDKs and service-role clients stay out of UI and pure domain modules.
