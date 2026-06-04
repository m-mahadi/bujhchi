# Block 39 — Admin support dashboard (web) — Mini-spec

**Mode:** 🟢 Lean in the build order, run as **🟡 Standard** at Monir's instruction (one adversarial review + error table; new public API surfaces + a non-critical schema migration). **Depends on:** 35. **Type:** ui.

## What this builds

A web-only `/admin` dashboard (cookie-session, admin-gated) plus the admin-only API
surfaces it needs, so a founder/admin can resolve "teacher paid but credits not
granted" and run grading/feature support **without direct DB access**.

Surfaces:

1. `/admin` shell + gate — cookie admin session; non-admin → 403 (`forbidden()`).
2. Teacher lookup by email → plan periods, credit lots (spendable + admin balance), recent deliveries, recent orders/fulfillments.
3. Student lookup by email → enrollments + submissions.
4. Fulfillments needing attention — `pending_fulfillment` / `failed_needs_admin`, plus paid orders with **no** fulfillment row.
5. Trigger manual **grant** / **refund** — client widgets calling the existing Block 35 Bearer + step-up endpoints.
6. `admin_audit_logs` filtered by target entity / admin.
7. Dead-letter grading jobs — **list**, **dismiss**, **retry** (new endpoints; retry reopens the run for one answer).
8. Per-teacher `real_grading` feature-flag toggle (new endpoint).
9. `scripts/bootstrap-admin.ts` — first admin (service-role only).
10. `POST /api/v1/admin/users` — create subsequent admins (Bearer + step-up + audit).

## Auth model (load-bearing)

- **Pages** render under the **cookie** session (`requireSession({ allow: ["admin"] })` + active `admin_users` row); a non-admin hits `forbidden()` → 403.
- **Mutations** keep the Block 35 boundary: **Bearer** admin JWT + `X-Step-Up-Token` (5-min HMAC, password re-auth) + `Idempotency-Key`. Client widgets read the access token from a browser Supabase client and call the API. No admin mutation runs on a page GET.
- Every admin mutation writes an `admin_audit_logs` row **in the same transaction** (RPC), per the admin compass.

## I/O per new surface

| Surface | Input | Output | Done when |
|---|---|---|---|
| `POST /api/v1/admin/users` | `{ email, password, full_name }` + Bearer + step-up + Idempotency-Key | `201 { admin_user_id, email }` | a step-up'd admin creates a second admin who can log in; audit row written |
| `POST /api/v1/admin/feature-flags` | `{ teacher_id, flag_key, enabled }` + Bearer + step-up + Idempotency-Key | `200 { flag_id, enabled }` | toggling `real_grading` flips `teacher_feature_flags`; audit row written |
| `GET /api/v1/admin/dead-letters` | Bearer (admin) | `200 { jobs: [{ msg_id, enqueued_at, code, run_id, answer_upload_id }] }` | lists messages on `grading_jobs_dead_letters` |
| `POST /api/v1/admin/dead-letters/:msg_id/dismiss` | `{ reason }` + Bearer + step-up + Idempotency-Key | `200 { dismissed: true }` | removes the queue message + audit |
| `POST /api/v1/admin/dead-letters/:msg_id/retry` | `{ reason }` + Bearer + step-up + Idempotency-Key | `200 { retried: true, run_status }` | reopens the run for that one answer, re-enqueues grading, removes the dead-letter + audit |
| Teacher/student/fulfillment/audit reads | server page (cookie admin) + query | rendered tables | the matching support views render for a seeded teacher/student |

## Error table

| Code | HTTP | Meaning | Caller fault? | Retryable? |
|---|---|---|---|---|
| `UNAUTHORIZED` | 401 | no/invalid bearer | yes | no |
| `FORBIDDEN` | 403 | bearer is not an active admin | yes | no |
| `STEP_UP_REQUIRED` | 401 | missing/invalid `X-Step-Up-Token` for this admin | yes | re-step-up |
| `STEP_UP_FAILED` | 401 | password re-auth failed (step-up mint) | yes | no |
| `VALIDATION_FAILED` | 400 | malformed body | yes | no |
| `IDEMPOTENCY_KEY_REQUIRED` | 400 | missing/invalid `Idempotency-Key` | yes | no |
| `IDEMPOTENCY_KEY_REUSED` | 422 | key reused with a different body | yes | no |
| `IDEMPOTENCY_IN_PROGRESS` | 409 | same key in flight | yes | yes |
| `RATE_LIMIT_EXCEEDED` | 429 | per-IP cap | yes | yes |
| `ADMIN_EMAIL_TAKEN` | 409 | email already an auth user (admin create) | yes | no |
| `TEACHER_NOT_FOUND` | 404 | feature-flag target teacher missing | yes | no |
| `DEAD_LETTER_NOT_FOUND` | 404 | `msg_id` not on the dead-letter queue | yes | no |
| `DEAD_LETTER_NOT_RETRYABLE` | 409 | message lacks ids, answer not `system_failure`, stale upload, or run not reopenable | yes | no |
| `INTERNAL_ERROR` | 500 | unexpected | no | yes |

## Migration 029 (RPCs, all service-only, each writes audit atomically)

- `admin_set_teacher_feature_flag(admin, teacher, flag_key, enabled)` — upsert + audit. `P3901` teacher missing.
- `admin_create_admin_user(actor_admin, new_auth_user_id, full_name, email)` — `auth_user_roles` + `admin_users` + audit. `P3904` identity conflict.
- `admin_list_dead_letter_grading_jobs(limit)` — read `pgmq.q_grading_jobs_dead_letters`.
- `admin_dismiss_dead_letter_grading_job(admin, msg_id, reason)` — `pgmq.delete` + audit. `P3903` missing.
- `admin_retry_dead_letter_grading_job(admin, msg_id, reason)` — reopen run for one answer (run→processing, +1 pending, re-lock only that submission, answer→uploaded, reset ledger row, re-enqueue `grading_jobs`), delete dead-letter + audit. `P3902` not retryable / `P3903` missing.

## Non-goals / deferred

- Suspending teachers/students; editing batches; deleting data.
- Live SSLCOMMERZ refund call (Block 35 leaves `payment_refunds` `requested`).
- A second `batch_processing_runs` row per delivery (the UNIQUE(delivery) constraint stands; retry reuses the existing run).
- Admin revoke flow (compass note) — not in this block.

## Validation

`supabase db reset` (029 clean) · `db:types` · `pnpm --filter @bujhchi/db typecheck` ·
`pnpm typecheck` · `pnpm --filter apps-web test` (new `admin-dashboard.test.ts`) ·
`pnpm rls:11` · `pnpm check:docs` · `git diff --check`. Adversarial review before acceptance.
