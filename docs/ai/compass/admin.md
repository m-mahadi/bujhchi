# admin

owner: Monir
lifecycle: signup_api_complete
blast_radius_unit: support repair flows, audit integrity, and high-risk manual actions
last_verified: 2026-06-04 @ block-39

## purpose

Owns admin/support action eligibility, repair workflows, manual grants, refunds, and audit-facing mutation rules. Also owns the request idempotency cache used by all state-changing API endpoints.

## schema_tables

All in `supabase/migrations/007_admin_and_notify.sql`:

| Table | Purpose |
|-------|---------|
| `admin_audit_logs` | **Append-only** security audit trail. `admin_user_id` nullable (teacher-initiated audited actions use `metadata` to carry the acting teacher id). `action_type` free-text. UPDATE and DELETE both blocked by trigger. |
| `idempotency_keys` | Request idempotency cache. PK is `(scope, idempotency_key)`. `status` (`in_flight`/`succeeded`/`failed`). Expires after `expires_at`. Used by all state-changing POST endpoints. |

Key constraints:
- `admin_audit_logs` has no status CHECK — action_type is free-text for flexibility
- `idempotency_keys.expires_at > created_at` enforced by check constraint
- `idempotency_keys.status` CHECK (`in_flight`, `succeeded`, `failed`)

## public_surface

- `packages/domain/src/admin/index.ts` — no verified domain symbols yet (placeholder).
- DB tables in `007_admin_and_notify.sql` are the stable surface for Block 35 (admin money-control API), Block 39 (admin dashboard).
- Block 11 RLS lets active, non-revoked admins read audit/support rows, while keeping `idempotency_keys` service/API-only.
- Block 13 signup APIs use `idempotency_keys` for 24-hour signup replay protection and write `admin_audit_logs.action_type = 'auth_signup_compensation_failed'` only when auth/profile compensation requires manual repair.
- **Block 35 — admin money-control API** (`apps/web/src/lib/admin/` + `apps/web/src/app/api/v1/admin/`):
  - `requireBearerAdminSession(request)` (`apps/web/src/lib/api/require-bearer-session.ts`) resolves an active `admin_users.id` from an admin bearer JWT.
  - Step-up: `apps/web/src/lib/api/step-up.ts` — stateless HMAC token (`signStepUpToken`/`verifyStepUpToken`/`readStepUpSecret`, `ADMIN_STEP_UP_SECRET`, constant-time compare, 5-min TTL). `POST /api/v1/admin/step-up` mints it after password re-auth.
  - `POST /api/v1/admin/credit-grants` → `admin_grant_credits` RPC (migration 027): `admin_granted` lot + atomic `admin_audit_logs` `credit_grant`. Beta's primary credit path.
  - `POST /api/v1/admin/refunds` → `admin_refund_order` RPC: atomic clawback/revoke (never deletes a lot) + `payment_refunds` + order→`refunded` + `admin_audit_logs` `refund`. Returns `balance_before`/`balance_after` (the `admin_credit_balance` accounting figure, may be negative).
  - All admin mutations require `X-Step-Up-Token` + `Idempotency-Key`; the token's admin must equal the calling admin. Errors: `STEP_UP_REQUIRED` (401), `STEP_UP_FAILED` (401), `TEACHER_NOT_FOUND` (404), `ORDER_NOT_REFUNDABLE` (409).
- **Block 39 — admin support dashboard** (`apps/web/src/app/admin/` + `apps/web/src/lib/admin/`):
  - Pages render under the **cookie** session (`/admin/layout.tsx` → `requireSession`-style gate + active `admin_users` row; non-admin → `forbidden()`/403). Read views use the service-role client (`lib/admin/support-views.ts`): teacher/student lookup-by-email, fulfillments-needing-attention (failed/pending + **paid orders with no `fulfillments` row** = the "paid but not granted" view), audit-log-by-entity, dead-letter list.
  - Mutations keep the Block 35 boundary (Bearer + `X-Step-Up-Token` + `Idempotency-Key`); client widgets mint the token via a browser Supabase client (`lib/supabase/browser.ts`, `lib/admin/admin-client.ts`). New endpoints: `POST /api/v1/admin/feature-flags` (→ `admin_set_teacher_feature_flag`), `POST /api/v1/admin/users` (auth user via service auth admin, then `admin_create_admin_user`; orphan rolled back on RPC failure; `ADMIN_EMAIL_TAKEN` 409), `POST /api/v1/admin/dead-letters/:msg_id/{dismiss,retry}` (→ `admin_dismiss_…`/`admin_retry_dead_letter_grading_job`).
  - Migration `029_admin_dashboard.sql` adds those five service-only RPCs (each writes `admin_audit_logs` atomically; SQLSTATEs `P3901`–`P3904`).

## allowed_dependencies

- `@bujhchi/types`
- `@bujhchi/shared`
- other domain modules only through explicit stable contracts

## forbidden_dependencies

- `@bujhchi/db` from pure domain code
- provider SDK calls in domain logic
- app UI internals

## key_files

- `supabase/migrations/007_admin_and_notify.sql`
- `supabase/migrations/013_rls_payments_notify_admin.sql`
- `apps/web/src/lib/api/idempotency.ts`
- `apps/web/src/lib/auth/signup.ts`
- `packages/db/tests/smoke-09.mjs` (proves audit log append-only guard; idempotency uniqueness)
- `packages/db/tests/rls-11.mjs`
- `apps/web/tests/auth-signup.test.ts`
- `packages/domain/src/admin/index.ts`
- `design/11-database-schema.md` §admin and admin_audit_logs
- `design/12-rls-design.md`

## non_obvious_patterns

- **`admin_audit_logs` is append-only** — both UPDATE and DELETE are blocked by a trigger. This is a security audit trail; any bypass is a compliance failure.
- **`admin_audit_logs.admin_user_id` is nullable.** High-stakes teacher actions (e.g., toggling `with_access_revoked` on an enrollment) also write to this table. In those cases `admin_user_id = NULL` and `metadata` carries the acting teacher id explicitly.
- **`admin_users` rows must never be deleted** (FK from `admin_audit_logs.admin_user_id` is `ON DELETE RESTRICT`). Revoke by setting `admin_users.status = 'revoked'` and removing the matching `auth_user_roles` row in one audited transaction.
- **First admin is created via a bootstrap script** (`scripts/bootstrap-admin.ts`, `pnpm bootstrap:admin`), not via the API. Requires `SUPABASE_SERVICE_ROLE_KEY`; it is fetch-based (no SDK dep), creates the auth user then calls `admin_create_admin_user` with a null actor (audit row `admin_user_id = NULL`), and rolls back the auth user if the RPC fails. Subsequent admins are created from the admin dashboard (Block 39) by an existing admin.
- **Dead-letter retry reopens an already-completed run for a single answer** (`admin_retry_dead_letter_grading_job`). By the time a grading job is on `grading_jobs_dead_letters`, `dead_letter_grading_job` has already released the run to `completed` and marked the answer `system_failure`. Retry sets the run back to `processing` (+1 `pending_count`), re-locks **only** the retried submission (`results_ready` → `locked_for_processing`), resets the answer to `uploaded` + its `worker_jobs` ledger token to `pending`, and re-enqueues `grading_jobs`. Every other student's `grade_results.results_released_at` stays set, so `private.release_processing_run` re-releases just the one answer and the 004 release invariant holds. A naive re-enqueue would **not** work — `complete_grading_job` no-ops on any run that is not `processing`.
- **Admin step-up auth** (Block 35): mutations on admin endpoints require `X-Step-Up-Token` header. The admin must have re-entered their password within the last 5 minutes.
- **Idempotency cache** (`idempotency_keys`) should be checked at the start of every state-changing POST. The flow: (1) attempt insert on `(scope, idempotency_key)` — if conflict, return cached response. (2) If insert succeeds (status = `in_flight`), process, then update to `succeeded`/`failed` with response.
- **`idempotency_keys` has no authenticated direct access.** API handlers own reads/writes with server credentials; client/admin JWTs must not inspect or mutate the cache directly.
- **`request_hash`** on `idempotency_keys` is a hash of the request body. If a client reuses an idempotency key with a different body, the server should reject with 422 rather than replaying the cached response from the different request.
- Signup idempotency scopes are route-specific (`POST:/api/v1/auth/teacher/signup`, `POST:/api/v1/auth/student/signup`). Matching `in_flight` rows return `IDEMPOTENCY_IN_PROGRESS` instead of calling Supabase Auth again.
- Signup compensation audit rows must not include passwords, refresh tokens, access tokens, or provider response bodies.
- Block 17 invalid join-code attempts write `admin_audit_logs.action_type = enrollment_join_invalid_code` with `admin_user_id = NULL` and metadata `{ student_id, attempted_code_sha256 }` only — inside the `student_join_batch_by_code` SECURITY DEFINER RPC because authenticated roles have no direct INSERT on this table.

## common_modification_recipes

- Treat admin changes as high-risk even when operationally small.
- Every admin mutation must write an `admin_audit_logs` row in the same transaction.
- Keep audited mutation rules explicit and separate from normal user flows.
- Update the consumer registry for any stable admin-only public surface.

## what_breaks_if_wrong

Support tools can silently mutate critical state, bypass audit expectations, or expose restricted evidence and payment data.
