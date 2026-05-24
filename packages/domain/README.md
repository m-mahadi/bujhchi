# packages/domain

Pure business rules, state transitions, and product decisions.

Owns:

- domain types;
- validation schemas that are not transport-specific;
- state transition rules;
- pure calculations;
- module public interfaces.

Must not own:

- Supabase clients;
- provider SDKs;
- service-role keys;
- HTTP route handlers;
- React components.

Every module exports from `src/<module>/index.ts`. Other modules should not import from `internal/`.
