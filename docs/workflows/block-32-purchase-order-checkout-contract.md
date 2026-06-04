# Block 32 — Purchase Order + SSLCOMMERZ Checkout Init Contract

Status: IMPLEMENTED + LOCALLY VALIDATED (typecheck 11/11 projects, payments 11/11, check:docs,
git diff --check) — NOT committed. Built under a declared Rigorous process exception (Codex/Kimi
unavailable in-env); independent Kimi spec+diff review still owed before acceptance; Monir approves.
Decisions: D1=30min checkout window, D2=reuse existing idempotency helper, D3=paid-guard trigger
deferred to Block 33. **Block 32 is pure-API: no migration, no RLS change.**
Planner: Claude Opus
Mode: 🔴 Rigorous
Baseline: `383e549 block 29` (Blocks 30–31 validated-uncommitted in the tree)
Owner: Monir (final authority)
Depends on: Block 11 (payment RLS), Block 13 (auth/session)

## Purpose

Block 32 creates the **teacher-side purchase intent + hosted-checkout initiation** half of the
payment flow. It does **not** move money or grant any benefit — Block 33 (webhook receiver) is the
only path that marks an order paid and fulfills it.

Two endpoints:

1. `POST /api/v1/payments/orders` — a teacher creates a `purchase_orders` row for a chosen
   `product_type`. The server computes the price from a version-controlled price book and snapshots
   it into `item_snapshot`. The client **cannot** set the amount.
2. `POST /api/v1/payments/orders/:order_id/checkout-sessions` — for a pending, unexpired order owned
   by the caller, the server creates a `payment_attempts` row and asks the payment gateway for a
   hosted-page session, returning the redirect URL.

## SSLCOMMERZ dependency decision (Monir, 2026-06-03)

We do **not** have an SSLCOMMERZ subscription yet. Decision: **build the full block against a
provider-adapter interface plus a hermetic sandbox fake.** This is the architecturally correct path
regardless of subscription status — CI must never hit a live payment provider, and the repo's
hermetic-fake discipline (`fakeGrade`, `fakeCreditChecker`) already establishes the pattern.

- `SslcommerzGateway` interface lives in `packages/integrations/src/payments/`.
- A **real adapter** (`sslcommerz.ts`) is coded but **env-gated and unexercised** — it reads store
  credentials from `env`, POSTs to the real v4 endpoint, and is never invoked in tests or without
  credentials present.
- A **deterministic fake** (`fake.ts`) implements the same interface and returns a stable
  `GatewayPageURL`. All "Done when" criteria pass through the fake.
- The adapter's request/response field names **mirror the real SSLCOMMERZ v4 API** (see §Public
  Surface → Gateway adapter) so wiring the live call later is "set env + flip the factory," no
  rearchitecting.

**Only genuinely deferred:** the live eyeball check that the redirect lands on the real hosted page.
That requires the account no matter what and is recorded as a skipped validation.

## Source Of Truth

- `AGENTS.md`, `docs/ai/block-status.md`
- `design/99999-build-order.md` — Block 32 spec (lines ~1156–1196); API conventions; round-1 fix
  (resource-style endpoints) and round-2 fix (snapshot includes price_book_version, granted_credits,
  validity_window, discount, channel)
- `design/04-business-model-and-credits.md` — price ladder, validity windows, snapshot requirements
- `design/07-state-machines-submission-and-payment.md` — payment state machine
- `design/10-release-staging-and-scope-cuts.md` — Apple-IAP channel gating (informs `channel`)
- `docs/ai/compass/billing.md` — table ownership, fulfillment-uses-snapshot rule, RLS posture
- `supabase/migrations/006_payments.sql` — `purchase_orders`, `payment_attempts` schema + constraints
- `supabase/migrations/013_rls_payments_notify_admin.sql` — payment-table RLS (revoke-all + select-only)
- `packages/contracts/src/*` — existing request/response schema + error-envelope patterns
- `apps/web/src/lib/api/errors.ts` — error code registry

## Scope

### Allowed paths

- `packages/contracts/src/payments.ts` (new) + `packages/contracts/src/index.ts` (export)
- `packages/contracts/src/price-book/v1.ts` (new) + `price-book/index.ts` (new)
- `packages/integrations/src/payments/{gateway,sslcommerz,fake,index}.ts` (new)
- `packages/integrations/src/index.ts` (export wiring, if present)
- `apps/web/src/app/api/v1/payments/orders/route.ts` (new — POST create order)
- `apps/web/src/app/api/v1/payments/orders/[order_id]/checkout-sessions/route.ts` (new)
- `apps/web/src/lib/payments/*` (new — server-side order + checkout logic, service client)
- `apps/web/src/lib/api/errors.ts` (add payment error codes)
- `apps/web/tests/payments-*.test.ts` (new)
- docs/registry updates after acceptance

**No migration in Block 32.** The `purchase_orders.status → 'paid'` service-role-only guard trigger is
deferred to Block 33 (it lives with the webhook handler, the only code that performs that transition).

### Non-goals (explicit stop conditions if touched)

- No webhook receiver, no marking orders paid, no fulfillment, no credit grant (all Block 33/34).
- No `paper_pack_*` / student products (Block 41).
- No top-up **UI** (Block 35) — this block is API only.
- No Apple IAP path. `channel` is captured but only `'web'` is exercised.
- No changes to grading, RLS read policies, auth, or any non-payment table.
- No real network call to SSLCOMMERZ in tests or CI.

## Drift And Contradictions Resolved

### C1: API enum `product_type` vs DB `purchase_type`

The build order's `CreateOrderRequest.product_type` is
`'plan_monthly' | 'topup_500' | 'topup_1500' | 'topup_3000' | 'topup_5000'`, but
`purchase_orders.purchase_type` only accepts `'teacher_plan' | 'teacher_topup' | 'student_paper_pack'`.

**Resolution:** `product_type` is the API/price-book key. The server maps:
`plan_monthly → teacher_plan`; `topup_* → teacher_topup`. The granular SKU is preserved inside
`item_snapshot.product_type`. `beneficiary_type = 'teacher'`, `teacher_id = caller`, `student_id = null`.

### C2: "Client cannot set the amount"

`CreateOrderRequest` carries **only** `product_type` (plus optional `Idempotency-Key` header). The
server looks up the active price-book entry and writes `amount_paisa` from it. Any amount-like field
in the body is ignored. A request for an unknown `product_type` → `400 INVALID_PRODUCT_TYPE`.

### C3: Where the order is created when authenticated clients have no write grant

Migration 013 does `revoke all … grant select` on `purchase_orders` for `authenticated`. So teachers
**cannot** insert orders directly — creation must go through the **service-role API route** after the
route authenticates the teacher and resolves their `teacher_id`. This is the same "service client +
ownership check" surface pattern used by the teacher result screens (Blocks 29–31). The route:
verifies the session, resolves `teacher_id`, then inserts via the service client.

### C4: Idempotency on order creation

Per API conventions, order creation accepts `Idempotency-Key` (required for create). **Drift check
done:** `apps/web/src/lib/api/idempotency.ts` already provides `beginIdempotentRequest` /
`finishIdempotentRequest` (scope-keyed against the `idempotency_keys` table, with replay caching and
request-hash mismatch detection), used by uploads/submissions/assignments. **Block 32 reuses it**
with a **per-teacher** scope `payments.orders.create:<teacher_id>`. (The scope MUST include the
teacher id: the request hash only covers `{product_type}` — 5 values — so a global scope would let
two teachers sharing an `Idempotency-Key` string collide and replay each other's `order_id`. Caught
in adversarial review C1.) No new idempotency table, no parallel mechanism.
`checkout-sessions` is naturally idempotent at the order level (one pending order → reuse the latest
non-terminal attempt rather than spawning duplicates) and does not require an `Idempotency-Key`.

### C5: Order expiry

`purchase_orders.expires_at` is set at creation (proposed: `now() + 30 minutes` for the checkout
window — confirm in D1). `checkout-sessions` rejects orders whose `status <> 'pending'` or
`expires_at < now()` → `409 ORDER_NOT_CHECKOUTABLE`. This satisfies "expired orders cannot initiate
checkout" deterministically without waiting real time (tests insert an already-expired order via the
service client / seed helper).

## Public Surface

### API contracts (`packages/contracts/src/payments.ts`)

```ts
// POST /api/v1/payments/orders   (teacher auth; Idempotency-Key required)
interface CreateOrderRequest {
  product_type: 'plan_monthly' | 'topup_500' | 'topup_1500' | 'topup_3000' | 'topup_5000'
}
interface CreateOrderResponse {
  order_id: string
  product_type: CreateOrderRequest['product_type']
  amount_paisa: number          // server-computed, integer paisa
  currency: 'BDT'
  price_book_version: string
  granted_credits: number       // 0 for plan? -> see snapshot note
  validity_days: number         // 30 for plan, 90 for top-ups
  validity_window_days: number | null
  discount_code: string | null
  discount_amount_paisa: number
  channel: 'web' | 'android_app' | 'ios_app'
  status: 'pending'
  expires_at: string            // ISO 8601 UTC
}

// POST /api/v1/payments/orders/:order_id/checkout-sessions   (teacher auth; no body)
interface CheckoutInitiatedResponse {
  payment_attempt_id: string
  redirect_url: string          // SSLCOMMERZ GatewayPageURL (or fake equivalent)
}
```

Errors (SCREAMING_SNAKE, standard envelope `{ error: { code, message, details?, request_id } }`):
`INVALID_PRODUCT_TYPE` (400), `ORDER_NOT_FOUND` (404), `ORDER_FORBIDDEN` (403 — order not owned by
caller), `ORDER_NOT_CHECKOUTABLE` (409 — not pending / expired), `GATEWAY_INIT_FAILED` (502 — gateway
returned FAILED / unreachable).

### Price book (`packages/contracts/src/price-book/v1.ts`)

Snapshotted into `item_snapshot` at order creation. Source: `design/04-business-model-and-credits.md`.

| product_type | list price | amount_paisa | granted_credits | validity_days | purchase_type |
|---|---:|---:|---:|---:|---|
| plan_monthly | Tk 2,000 | 200000 | 500 (included) | 30 | teacher_plan |
| topup_500    | Tk 1,000 | 100000 | 500   | 90 | teacher_topup |
| topup_1500   | Tk 2,700 | 270000 | 1500  | 90 | teacher_topup |
| topup_3000   | Tk 5,100 | 510000 | 3000  | 90 | teacher_topup |
| topup_5000   | Tk 8,000 | 800000 | 5000  | 90 | teacher_topup |

`item_snapshot` (jsonb) shape — round-2 fix requires all of these:

```jsonc
{
  "price_book_version": "v1",
  "product_type": "topup_1500",
  "purchase_type": "teacher_topup",
  "list_price_paisa": 270000,
  "discount_amount_paisa": 0,
  "net_price_paisa": 270000,
  "granted_credits": 1500,
  "validity_days": 90,
  "channel": "web"
}
```

Every order snapshots the **active** version. When v2 ships, in-flight orders complete at v1 prices.
`discount_amount_paisa` is 0 in V1 (founder-offer discounts are a later concern; the field exists now
so the snapshot shape is stable).

### Gateway adapter (`packages/integrations/src/payments/`) — mirrors SSLCOMMERZ v4

The interface field names follow the real v4 session API so the live adapter is a thin mapping.
Endpoints (real adapter only): sandbox `https://sandbox.sslcommerz.com/gwprocess/v4/api.php`,
live `https://securepay.sslcommerz.com/gwprocess/v4/api.php` (POST, `x-www-form-urlencoded`).

```ts
// gateway.ts
export interface SslcommerzSessionRequest {
  // store_id / store_passwd are injected by the real adapter from env — NOT passed by callers
  total_amount: string        // decimal string, 2dp, BDT (e.g. "2700.00")
  currency: 'BDT'
  tran_id: string             // our payment_attempt_id (unique)
  product_category: string    // e.g. "credits" | "plan"
  product_name: string        // human label, e.g. "Bujhchi top-up 1500 credits"
  product_profile: string     // "non-physical-goods"
  success_url: string
  fail_url: string
  cancel_url: string
  ipn_url: string             // -> /api/v1/webhooks/sslcommerz (Block 33)
  cus_name: string
  cus_email: string
  cus_add1: string
  cus_city: string
  cus_postcode: string
  cus_country: string         // "Bangladesh"
  cus_phone: string
  shipping_method: 'NO'
  num_of_item: number         // 1
  emi_option: 0
  value_a?: string            // purchase_order_id  (pass-through, echoed in webhook)
  value_b?: string            // payment_attempt_id (pass-through, echoed in webhook)
}

export interface SslcommerzSessionResponse {
  status: 'SUCCESS' | 'FAILED'
  failedreason?: string
  sessionkey?: string
  GatewayPageURL?: string         // primary redirect target (exact v4 casing)
  redirectGatewayURL?: string
  directPaymentURLBank?: string
  directPaymentURLCard?: string
  gw?: unknown
}

export interface SslcommerzGateway {
  createSession(req: SslcommerzSessionRequest): Promise<SslcommerzSessionResponse>
}
```

- **`sslcommerz.ts` (real, env-gated, unexercised):** reads `SSLCZ_STORE_ID`, `SSLCZ_STORE_PASSWD`,
  `SSLCZ_IS_SANDBOX` from env; URL-encodes the form (adding `store_id`/`store_passwd`); POSTs; parses
  JSON. **Never logs `store_passwd`** or the full response. Throws a typed error on non-SUCCESS so the
  route maps it to `GATEWAY_INIT_FAILED`. Server-side only (lives in integrations, never imported by
  UI).
- **`fake.ts` (deterministic):** validates that all mandatory v4 fields are present and non-empty
  (so tests catch a malformed request), then returns
  `{ status: 'SUCCESS', sessionkey: 'FAKE-' + tran_id, GatewayPageURL: 'https://sandbox.sslcommerz.com/EasyCheckOut/testcde' + sessionkey }`.
  A reserved test input (e.g. a sentinel `value_a`) can force `{ status: 'FAILED', failedreason }`
  to exercise the `GATEWAY_INIT_FAILED` path.

The route stores the gateway's `sessionkey` + sanitized response into `payment_attempts.provider_response`
(never the store password), sets `status='pending_gateway'`, `provider='sslcommerz'`, and returns the
`GatewayPageURL` as `redirect_url`.

## Database touch — none (paid-guard trigger deferred to Block 33)

The build order mentions: *"A DB trigger (not RLS) rejects any update that flips
`purchase_orders.status` to `'paid'` from any role except `service_role`."* **Decision (Monir,
2026-06-03): this trigger lands in Block 33, not Block 32.** Rationale: the only code that ever
transitions an order to `'paid'` is the Block 33 webhook handler, so the guard belongs with it.
Block 32 introduces no `'paid'` path, and migration 013 already revokes all writes on
`purchase_orders` from `authenticated`/`anon` (select-only), so the meantime is safe.

Block 32 therefore adds **no migration** and changes **no RLS**. Order/attempt rows are written via
the service-role client inside the API routes.

## Validation

```powershell
pnpm --filter apps-web test           # payments route + logic tests (via fake gateway)
pnpm --filter @bujhchi/contracts test  # price-book + contract shape, if package has tests
pnpm typecheck
pnpm check:docs
git diff --check
```

No migration in Block 32, so no `db reset` / `rls:11` is required for this block.

**Skipped (state exactly in the report):** live SSLCOMMERZ sandbox redirect (no subscription);
real provider credentials.

## Test plan → "Done when" mapping

Build-order done-when: *"in sandbox, creating an order then initiating checkout redirects to the
SSLCOMMERZ page; a tampered amount in the request is ignored; expired orders cannot initiate
checkout."*

1. **Create → checkout happy path (fake):** create `topup_1500` → order has `amount_paisa=270000`,
   response and row snapshot correct; checkout-session → `payment_attempts` row (`pending_gateway`),
   response `redirect_url` is the fake GatewayPageURL. ✅ covers "redirects to the page."
2. **Tampered amount ignored:** POST body with an extra `amount_paisa`/`total_amount` field → order
   amount still equals the price-book value. ✅
3. **Expired order cannot checkout:** seed an order with `expires_at` in the past → checkout-session
   → `409 ORDER_NOT_CHECKOUTABLE`, no `payment_attempts` row created. ✅
4. **Ownership:** teacher B tries to checkout teacher A's order → `403 ORDER_FORBIDDEN`.
5. **Unknown product_type:** `400 INVALID_PRODUCT_TYPE`, no row written.
6. **Idempotent create:** same `Idempotency-Key` twice → one order, same `order_id` returned.
7. **Gateway failure mapped:** fake forced to `FAILED` → `502 GATEWAY_INIT_FAILED`, attempt row
   marked `failed` (not `pending_gateway`).
8. **Repeated checkout:** calling checkout again for the same pending order reuses the existing
   `pending_gateway` attempt + redirect URL instead of creating duplicate attempts.

(The `status → 'paid'` guard-trigger test belongs to Block 33, where the trigger ships.)

## Stop Conditions

- Need to touch any non-payment table, RLS read policy, auth, or grading.
- Idempotency requires a new table and no reusable mechanism exists (→ D2, ask Monir).
- The paid-guard trigger turns out to need broader schema changes than one additive migration (→ D3).
- Any requirement to actually call SSLCOMMERZ over the network to pass a test.
- Diff sprawls beyond the allowed paths.

## Open decisions for Monir

- ~~D1 — order checkout window~~ — **resolved**: `expires_at = now() + 30 min`.
- ~~D2 — idempotency~~ — **resolved**: reuse `apps/web/src/lib/api/idempotency.ts` (scope
  `payments.orders.create`).
- ~~D3 — paid-guard trigger~~ — **resolved**: deferred to Block 33 (ships with the webhook handler,
  the only code that transitions an order to `'paid'`). Block 32 adds no migration.

All open decisions resolved. Implementation may proceed (under the declared Rigorous process
exception; independent review still owed before acceptance).

## Role separation (Rigorous)

- This document is the **contract/spec pack only** (Claude Opus's assigned role). No implementation
  code has been written.
- **Next required step: an independent spec audit (Kimi) before any code.** `opencode`/Kimi cannot
  run non-interactively in this environment (confirmed exit 58), so Monir must run the Kimi spec
  audit, or explicitly route implementation to Claude as a declared process exception with an
  independent diff review afterward.
- Claude must not plan + implement + review + approve this block. Monir is the final approver.
