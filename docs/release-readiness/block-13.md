# Block 13 Release Readiness

Date: 2026-05-31
Risk level: high

Verdict: acceptable pending founder approval.

Block 13 adds teacher/student signup APIs and a password-reset request API. Public signup uses Supabase Auth email signup for verification email ownership, then creates Bujhchi role/profile state through the service-role-only `create_signup_identity()` RPC. Signup POSTs require `Idempotency-Key`, return standard error envelopes, and never return access or refresh tokens.

## Contract

- [x] Interface Contract was reviewed and frozen before implementation began.
- [x] Kimi spec audit was clean after Opus reset fixes.
- [x] Kimi test audit findings were addressed before implementation.
- [x] Existing test suite and Block 13 tests are run in local validation.

## Scope

- [x] Implementation touches only Block 13 web auth, contracts, additive SQL RPC/config, docs, and generated DB types.
- [x] No forbidden dependency was accessed.
- [x] No login/session UI, join flow, billing, grading, or admin signup was added.

## Blast Radius

- [x] Consumer Registry updated for new auth endpoints and `db:create_signup_identity`.
- [x] Identity/admin compass files updated.
- [x] Existing RLS/smoke suites remain part of final validation.

## Observability

- [x] Every API response includes `X-Request-Id`.
- [x] Error bodies include `request_id`.
- [x] Compensation-pending path writes `admin_audit_logs.action_type = 'auth_signup_compensation_failed'`.
- [x] No response includes passwords, access tokens, refresh tokens, provider stack traces, or SQL details.

## Rollout And Rollback

- [x] Rollout is additive: routes plus additive service-role-only RPC.
- [x] Rollback is `AUTH_SIGNUP_ENABLED=false` plus route rollback if needed.
- [x] RPC is granted only to `service_role`; anon/authenticated callers must use the API.
- [x] Supabase local email confirmations are enabled in `supabase/config.toml`; seed helpers still create confirmed users through admin APIs.

## Data And Privacy

- [x] New collected data is limited to full name, email, and password for signup. Password is sent only to Supabase Auth.
- [x] Email/full name are treated as confidential PII.
- [x] Password reset returns the same public shape for known and unknown valid emails.

## High-Risk Notes

- [x] Local rate limiting is in-memory and explicitly scoped to this local/beta scaffold. The helper boundary can be replaced with Redis later.
- [x] Auth/Profile non-transactionality is handled through defensive compensation and test-only fault coverage.
- [x] Inbucket email arrival is a release-readiness/manual check, not a hidden unit-test assertion.

Validated locally during Block 13:

- `pnpm exec supabase db reset --workdir .`
- `pnpm db:start` after config change
- `pnpm --filter apps-web test`
- `pnpm db:types`
- `pnpm --filter apps-web typecheck`
