# Block 35 — Teacher Top-up UI + Admin Refund/Grant Contract

Status: SPEC — implementation pending (blinded). Built under a declared Rigorous **process exception**
(Codex unavailable; Monir routed implementation to a blinded Claude implementer). The implementer
works from THIS contract only and never sees the behavioral tests — it receives pass/fail + scrubbed
failure summaries. Independent Kimi review is owed before acceptance; Monir is final approver.
Planner / test author: Claude Opus (conductor)
Mode: 🔴 Rigorous
Baseline: `32ab9f3 commit 34` (clean tree)
Owner: Monir (final authority)
Depends on: Block 32 (orders/checkout), Block 33 (fulfillment), Block 34 (`packages/credits`,
`grant_credit_lot`), Block 09/11 (payment + admin schema/RLS)

## Purpose

Block 35 adds the **admin money-control surface** and a teacher billing view:

1. **Admin step-up auth** — a short-lived token proving the admin re-entered their password within the
   last 5 minutes, required on every admin mutation (`X-Step-Up-Token` header).
2. `POST /api/v1/admin/credit-grants` — admin grants credits to a teacher (beta's primary credit
   path), atomically with an `admin_audit_logs` row.
3. `POST /api/v1/admin/refunds` — admin refunds a paid order: revoke the benefit via a **clawback**
   (never delete/zero history), record a `payment_refunds` row, and write the audit — all atomic.
4. **Teacher billing view (web, light)** — shows the teacher's credit balance + plan status with a
   beta-gated "Buy credits — contact us" CTA (no live checkout; the live SSLCOMMERZ subscription is
   deferred per the payment strategy).

## Scope decision (load-bearing — read before judging "completeness")

- The **admin API (step-up + grant + refund + balance)** is the Rigorous, behaviorally-tested core
  (all of the Block 35 done-when except the deferred live-purchase line lives here). It is built by the
  **blinded implementer** and covered by the hidden suite.
- The **teacher top-up UI** is, per the payment strategy (`docs/ai/block-status.md`), **beta-gated to a
  "contact us" message** — no live SSLCOMMERZ page is linked during beta. So the web deliverable is a
  minimal `/teacher/billing` page (balance + plan + a disabled/"contact us" CTA). The **Expo** top-up
  screen and any **live checkout wiring** are **deferred** (need the subscription + the iOS Apple-IAP
  SKU gating from doc 10). Not in the hidden suite (UI).
- Done-when line "teacher buys 500 credits in sandbox → balance 500 → held delivery transitions to
  processing" is **deferred**: it needs the live payment flow (no subscription) and the held-run retry
  + grading deduction (deferred in Block 34). The *equivalent beta path* — admin grants 500 → balance
  reflects it → `realCreditChecker` returns `ok` — IS covered.

## Source Of Truth

- `design/99999-build-order.md` — Block 35 spec (lines ~1257–1282); API conventions (step-up header,
  Idempotency-Key, error envelope)
- `supabase/migrations/006_payments.sql` — `purchase_orders`, `payment_attempts`, `fulfillments`,
  `credit_lots`, `credit_transactions` (`clawback` type), `teacher_plan_periods`, `payment_refunds`
- `supabase/migrations/007_admin_and_notify.sql` — `admin_audit_logs` (append-only)
- `supabase/migrations/001_identity.sql` — `admin_users`
- `supabase/migrations/009_rls_identity.sql` — `private.is_admin()`
- `supabase/migrations/026_credit_grant_spend.sql` — `grant_credit_lot` (reused by admin grant),
  `spend_credits`; `packages/credits` (`createRealCreditChecker`)
- `apps/web/src/lib/api/require-bearer-session.ts` — session pattern to mirror for admin
- `apps/web/src/lib/api/idempotency.ts` — `beginIdempotentRequest`/`finishIdempotentRequest`/
  `getIdempotencyKey`/`hashRequestBody`
- `apps/web/src/lib/payments/create-order.ts` — the idempotent service-role API route pattern
- `docs/ai/compass/billing.md` — credit/refund rules ("never delete a spent lot; insert a clawback")

## Drift And Contradictions Resolved

### C1: Two balance notions — spendable vs admin accounting

There are deliberately **two** balances, and they differ after a refund:

- **Spendable balance** (gates grading; Block 34 `realCreditChecker` / `spend_credits`): `Σ
  remaining_amount over credit_lots WHERE status='active' AND not expired`. A **revoked** lot is
  excluded, so refunded credits stop being spendable. *No change to Block 34 is needed* — refund
  revokes the lot, which these already filter out.
- **Admin accounting balance** (the dashboard number that may go **negative**; used for refund
  before/after audit): `Σ remaining_amount over ALL lots (any status) + Σ delta_amount over
  credit_transactions WHERE transaction_type IN ('clawback','admin_adjustment')`. This is the build
  order's "sums lot remainders plus transactions" figure.

Worked examples (single lot, granted 500):
- **Unspent, refunded:** lot revoked, remaining stays 500, clawback −500 → admin balance `500 + (−500)
  = 0`; spendable `0` (revoked). Matches "balance goes to 0, lot row preserved with clawback."
- **Partially spent (remaining 250), refunded:** lot revoked, remaining stays 250, clawback −500 →
  admin balance `250 + (−500) = −250` (surfaced for follow-up); spendable `0`. Matches "balance
  reflects clawback … below zero … no rows deleted."

### C2: Refund preserves history (never delete/zero)

Refund **does not** delete or zero a `credit_lots` row or its `remaining_amount`. It sets the lot
`status='revoked'` (so spendable excludes it) and inserts a compensating `credit_transactions`
`clawback` row with `delta_amount = -(granted_amount)`. A plan-period refund sets the period
`status='revoked'`, `revoked_at=now()`, `revoked_reason=reason`, and revokes its `included` lot the
same way. The `credit_transactions`/`payment_refunds`/`admin_audit_logs` ledgers are append-only.

### C3: Step-up token mechanism (stateless HMAC)

No admin session/step-up infra exists yet. Resolution: a **stateless HMAC token** (no new table):
`step_up_token = base64url(JSON{admin_user_id, exp}) + '.' + base64url(HMAC_SHA256(payload, secret))`.
Secret from `process.env.ADMIN_STEP_UP_SECRET`. Minted by `POST /api/v1/admin/step-up` after the admin
re-authenticates (password). Verified on every admin mutation: signature valid, not expired, and the
token's `admin_user_id` equals the calling admin's id. TTL = 5 minutes.

### C4: Atomic audit ("same transaction as the mutation")

The grant and refund mutations + their `admin_audit_logs` row must be one transaction → each is a
single Postgres RPC (`admin_grant_credits`, `admin_refund_order`). The admin grant reuses
`grant_credit_lot` internally (same transaction) and appends the audit row.

### C5: API `product_type`/origin for admin grant

Admin grants use credit-lot `origin='admin_granted'` (no order, no plan period required); the RPC sets
`expires_at = now() + 90 days` (default) unless a value is supplied.

## Public Surface

### Step-up (`apps/web/src/lib/api/step-up.ts` + `POST /api/v1/admin/step-up`)

```ts
export function signStepUpToken(adminUserId: string, secret: string, nowMs?: number, ttlMs?: number): string;
export interface StepUpVerifyResult { valid: boolean; adminUserId?: string; reason?: 'malformed'|'bad_signature'|'expired' }
export function verifyStepUpToken(token: string, secret: string, nowMs?: number): StepUpVerifyResult;
export function readStepUpSecret(): string | null; // ADMIN_STEP_UP_SECRET
```

`POST /api/v1/admin/step-up` (admin bearer; body `{ password: string }`) → re-authenticates the admin
(anon `signInWithPassword` against the admin's email) and returns
`{ step_up_token: string, expires_at: string }` (201). Wrong password → `401 STEP_UP_FAILED`.

### Admin session (`apps/web/src/lib/api/require-bearer-session.ts`, add)

```ts
export type BearerAdminSessionResult =
  | { ok: true; supabase: Client; userId: string; role: 'admin'; adminUserId: string }
  | { ok: false; reason: 'unauthorized' | 'forbidden' };
export async function requireBearerAdminSession(request: Request): Promise<BearerAdminSessionResult>;
```

Mirrors the teacher helper: validates the bearer JWT, requires `role==='admin'`, resolves the active
`admin_users.id`. Inactive/non-admin → `forbidden`; no token → `unauthorized`.

### `POST /api/v1/admin/credit-grants`

Headers: admin `Authorization: Bearer`, `X-Step-Up-Token`, `Idempotency-Key`. Body
`{ teacher_id: string, amount: number, reason: string }`. →
```ts
interface CreateCreditGrantResponse {
  credit_lot_id: string; teacher_id: string; granted_amount: number;
  admin_audit_log_id: string; balance_after: number;   // admin accounting balance
}
```
Flow: admin session → step-up verify (token admin == session admin) → idempotency → RPC
`admin_grant_credits(p_admin_user_id, p_teacher_id, p_amount, p_reason, p_expires_at default null)`
(reuses `grant_credit_lot` + audit). `201`. Errors: `STEP_UP_REQUIRED` (401, missing/invalid/expired
token), `VALIDATION_FAILED` (400, amount≤0 / missing reason), `TEACHER_NOT_FOUND` (404).

### `POST /api/v1/admin/refunds`

Headers: admin bearer, `X-Step-Up-Token`, `Idempotency-Key`. Body
`{ purchase_order_id: string, reason: string }`. →
```ts
interface CreateRefundResponse {
  refund_id: string; purchase_order_id: string; clawback_amount: number;
  admin_audit_log_id: string; balance_before: number; balance_after: number;
}
```
Flow: admin session → step-up verify → idempotency → RPC `admin_refund_order(p_admin_user_id,
p_purchase_order_id, p_reason)`. The RPC (atomic): loads the `paid` order + its `fulfillment` +
`paid_payment_attempt`; computes `balance_before`; revokes the benefit (credit-lot fulfillment → lot
`status='revoked'` + `clawback` txn `-granted_amount`; plan fulfillment → period `status='revoked'`,
`revoked_at`, `revoked_reason`, plus revoke + clawback its `included` lot); inserts a `payment_refunds`
row (`provider` from the attempt, `amount_paisa` = order amount, `status='requested'`, `reason`,
`admin_user_id`, `eligibility_snapshot` = `{balance_before}`); sets the order `status='refunded'`,
`refunded_at=now()`; computes `balance_after`; inserts `admin_audit_logs` (`action_type='refund'`,
target = order, metadata `{reason, clawback_amount, balance_before, balance_after, credit_lot_id|teacher_plan_period_id}`).
`201`. Errors: `STEP_UP_REQUIRED` (401), `ORDER_NOT_FOUND` (404), `ORDER_NOT_REFUNDABLE` (409 — order
not `paid`, or already `refunded`, or no fulfillment).

### Teacher billing view (light, web only — not hidden-tested)

`GET` page `apps/web/src/app/teacher/billing/page.tsx` (+ loader `apps/web/src/lib/teacher/billing.ts`)
showing the teacher's **spendable** balance (`Σ active non-expired lot remaining`) + active plan status
(period end), and a beta CTA "Buy credits — currently in beta, contact us" (no live link). Service
client + `teacher_id` ownership (payment tables are select-only under RLS). Expo screen + live checkout
deferred.

### Server handlers (pinned names — routes delegate to these)

The route files are thin and delegate to exported handlers (mirrors `handleCreateOrder`). Pin these
exact exports so the route is testable directly:

- `apps/web/src/lib/admin/step-up.ts` → `export async function handleAdminStepUp(request: Request): Promise<Response>`
- `apps/web/src/lib/admin/credit-grants.ts` → `export async function handleCreateCreditGrant(request: Request): Promise<Response>`
- `apps/web/src/lib/admin/refunds.ts` → `export async function handleCreateRefund(request: Request): Promise<Response>`

`apps/web/src/lib/api/step-up.ts` exports `signStepUpToken` / `verifyStepUpToken` / `readStepUpSecret`
as in §Step-up. Each `route.ts` (`step-up`, `credit-grants`, `refunds`) just calls its handler.

### Migration `027_admin_refund_grant.sql`

- `alter table public.teacher_plan_periods add column revoked_at timestamptz, add column revoked_reason text;`
- `public.admin_grant_credits(p_admin_user_id uuid, p_teacher_id uuid, p_amount integer, p_reason text, p_expires_at timestamptz default null) returns table (credit_lot_id uuid, granted_amount integer, admin_audit_log_id uuid, balance_after integer)` — reuses `grant_credit_lot` (origin `admin_granted`), then inserts `admin_audit_logs`. Raises `P3501` if the teacher doesn't exist.
- `public.admin_refund_order(p_admin_user_id uuid, p_purchase_order_id uuid, p_reason text) returns table (refund_id uuid, clawback_amount integer, admin_audit_log_id uuid, balance_before integer, balance_after integer)` — atomic refund per §refunds. Raises `P3502` if order missing, `P3503` if not refundable.
- Optional helper `private.admin_credit_balance(p_teacher_id uuid) returns integer` = `Σ remaining(all lots) + Σ clawback/admin_adjustment deltas` (used for before/after).

All RPCs `security definer`, `set search_path=''`, `revoke all from public, anon, authenticated`,
`grant execute to service_role`. **No new tables** → `block-status.md` gets a `(no tables — …)` nav row
(migration 027 alters one table + adds RPCs).

## Failure Taxonomy

| code / SQLSTATE | http | caller_fault | retryable | behavioral_description | do_not_leak |
|---|---|---|---|---|---|
| `STEP_UP_REQUIRED` | 401 | yes | yes (re-auth) | `X-Step-Up-Token` missing, malformed, bad signature, expired, or for a different admin. No mutation. | the secret, token internals |
| `STEP_UP_FAILED` | 401 | yes | yes | Step-up mint: wrong password. | password, auth internals |
| `UNAUTHORIZED`/`FORBIDDEN` | 401/403 | yes | no | Not an admin bearer session. | — |
| `VALIDATION_FAILED` | 400 | yes | no | `amount<=0` / missing `reason`/ids. No write. | — |
| `TEACHER_NOT_FOUND` / `P3501` | 404 | yes | no | Grant target teacher missing. No write. | other teachers |
| `ORDER_NOT_FOUND` / `P3502` | 404 | yes | no | Refund order missing. No write. | other orders |
| `ORDER_NOT_REFUNDABLE` / `P3503` | 409 | yes | no | Order not `paid`, already `refunded`, or no fulfillment. No write. | order internals |
| `IDEMPOTENCY_*` | 400/409/422 | yes | varies | Standard idempotency-helper outcomes. | — |

## Validation

```powershell
pnpm exec supabase db reset --workdir .
pnpm db:types
pnpm --filter @bujhchi/db typecheck
pnpm --filter apps-web test          # admin step-up + grant + refund suites (hidden from implementer)
pnpm typecheck
pnpm rls:11
pnpm check:docs
git diff --check
```

**Skipped (state exactly in the report):** live SSLCOMMERZ refund call (no subscription — the
`payment_refunds` row is `requested`, money-return is manual); Expo top-up screen; iOS Apple-IAP gating.

## Test plan → "Done when" mapping

Build-order done-when (admin-testable subset):

1. **Admin grant → balance + audit** *(chain)* — `POST /admin/credit-grants {teacher, 500, reason}`
   with a valid step-up token → 201; admin accounting balance +500; one `admin_audit_logs` row with the
   reason; `realCreditChecker` returns `ok` for ≤500 (the beta equivalent of "buys 500 → balance 500").
   ✅
2. **Refund unspent lot → balance 0, preserved, clawback** *(chain)* — seed a paid topup order +
   fulfillment + lot (granted 500, remaining 500). `POST /admin/refunds {order, reason}` → 201;
   `balance_after = 0`; lot row still exists with `remaining_amount=500` and `status='revoked'`; a
   `clawback` `credit_transactions` row of `-500` exists; order `status='refunded'`; audit row present.
   ✅ verbatim.
3. **Refund partially-spent lot → negative, before/after, no deletes** *(chain)* — lot granted 500,
   remaining 250 (simulated spend). Refund → `balance_before=250`, `balance_after=-250`; clawback `-500`;
   no `credit_lots`/`credit_transactions` rows deleted; audit metadata captures before/after. ✅
4. **No step-up token → 401** — grant/refund without `X-Step-Up-Token` → `401 STEP_UP_REQUIRED`, no
   write. ✅
5. **Expired step-up token → 401** — token minted with an exp in the past → `401 STEP_UP_REQUIRED`, no
   write. ✅
6. **Idempotent grant** — same `Idempotency-Key` twice → one grant, one lot, replayed response. ✅
7. **Step-up belongs to the caller** — a token signed for admin B used by admin A → `401
   STEP_UP_REQUIRED`. ✅
8. **Non-admin / unauthenticated** — teacher bearer or no bearer on an admin endpoint → 403 / 401. ✅

## Stop Conditions

- Need to modify committed Block 33/34 SQL or the grading pipeline.
- A refund path that deletes/zeroes a `credit_lots` row or mutates an append-only ledger.
- Step-up secret or password appearing in logs, audit metadata, or responses.
- Any client-role write grant to payment/credit/admin tables (stay service/RPC-only).
- Diff sprawls beyond the allowed paths.

## Allowed paths

- `supabase/migrations/027_admin_refund_grant.sql` (new)
- `packages/db/src/types.ts` (regenerated)
- `apps/web/src/lib/api/step-up.ts` (new)
- `apps/web/src/lib/api/require-bearer-session.ts` (add `requireBearerAdminSession`)
- `apps/web/src/lib/api/errors.ts` (add admin/step-up codes)
- `apps/web/src/lib/admin/**` (new — grant/refund server logic, service client)
- `apps/web/src/app/api/v1/admin/step-up/route.ts`, `.../admin/credit-grants/route.ts`,
  `.../admin/refunds/route.ts` (new)
- `apps/web/src/lib/teacher/billing.ts` + `apps/web/src/app/teacher/billing/page.tsx` (new, light)
- `packages/contracts/src/admin.ts` (+ index export) if request/response schemas are added there
- `apps/web/tests/admin-*.test.ts` — **authored by the conductor, hidden from the implementer**
- docs/registry updates after acceptance

## Role separation (Rigorous + blinded tests)

- This document is the **contract/spec pack** (Opus). The **behavioral tests are authored separately by
  the conductor and never shown to the implementer**, which builds strictly from this contract and
  learns only pass/fail + scrubbed failure descriptions (no test source/literals; honors `do_not_leak`).
- The implementer must not read `apps/web/tests/admin-*.test.*` or any `*.test.*` for this block.
- Independent Kimi spec+diff review is owed before acceptance (substitute: `adversarial-reviewer`).
  Monir is the final approver. No commit without Monir's explicit ask.
