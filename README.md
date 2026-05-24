# Bujhchi

Bujhchi is a Supabase-first modular monolith for teacher-led assignment grading, student feedback, credits, and later student self-practice.

Start coding in this folder:

```txt
D:\bujhchi
```

Do not start a separate project folder. This folder is the repo root.

## Current build stance

The design docs point to this shape:

- `apps/web` - Next.js app, admin UI, and `/api/v1` route handlers.
- `apps/mobile` - Expo teacher/student app.
- `apps/worker` - background worker for grading, parsing, retries, and notifications.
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
- `implementation/` contains earlier implementation planning notes.
- `phase-1-grading-prototype/` contains existing grading prototype code and should be treated as reference/prototype code.
- `Bujhchi teacher dashboard/` contains earlier UI mock/prototype material.
- `past papers/` contains sample papers used for prototype and eval work.

Generated dependencies, local tool state, build artifacts, APKs, and secrets are intentionally ignored by git.
