# packages/contracts

Shared web/mobile/worker API contracts.

Owns:

- request and response schemas;
- API error envelopes;
- platform fields;
- shared API types.

Must not own:

- database row shapes for mixed-sensitive tables;
- domain decisions;
- server-only dependencies.
