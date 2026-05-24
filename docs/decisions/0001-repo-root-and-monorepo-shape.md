# 0001 - Repo Root And Monorepo Shape

## Status

Accepted.

## Decision

`D:\bujhchi` is the repo root and the long-term working folder.

Bujhchi uses a TypeScript workspace monorepo with:

- `apps/web`
- `apps/mobile`
- `apps/worker`
- `packages/types`
- `packages/contracts`
- `packages/domain`
- `packages/db`
- `packages/integrations`
- `packages/shared`
- `packages/ui`

## Rationale

This matches the architecture docs:

- modular monolith plus worker;
- Supabase-first backend;
- shared web/mobile API contracts;
- domain modules kept pure;
- provider and service-role code kept out of clients and pure domain code.

## Consequences

New code should not be started in a second folder. Prototype and spike code belongs under `reference/`, while production code should land in the root `apps/` and `packages/` layout.
