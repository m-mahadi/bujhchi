# packages/contracts

Shared web/mobile/worker API contracts.

Owns:

- request and response schemas;
- API error envelopes;
- platform fields;
- shared API types.

Block 13 exports auth request parsers and response types from `src/auth.ts` for teacher signup, student signup, and password-reset request APIs.

Must not own:

- database row shapes for mixed-sensitive tables;
- domain decisions;
- server-only dependencies.
