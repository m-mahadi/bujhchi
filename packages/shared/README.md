# packages/shared

Small cross-cutting utilities used by more than one package.

Must stay boring. If a utility knows product rules, it probably belongs in `packages/domain`.

## Current exports

- request-id / correlation-id helpers in `src/request-context.ts`

The Block 07 convention is:

- HTTP uses `X-Request-Id`
- worker jobs and logs store the same value as `correlation_id`

This package intentionally does not pick a logger or tracing framework yet.
