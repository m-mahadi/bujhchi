# Block 34 — Credit Lot Grant + Spend (real creditChecker) Contract

Status: SPEC — implementation pending (blinded). Built under a declared Rigorous **process exception**
(Codex unavailable; Monir routed implementation to a blinded Claude implementer). The implementer
works from THIS contract only and never sees the behavioral tests — it receives pass/fail + scrubbed
failure summaries. Independent Kimi review is owed before acceptance; Monir is final approver.
Planner / test author: Claude Opus (conductor)
Mode: 🔴 Rigorous
Baseline: `3ed1ac6 upto 35 now` (Blocks 30–33 validated-uncommitted in the tree)
Owner: Monir (final authority)
Depends on: Block 33 (fulfillment writes lots), Block 09/11 (credit schema + RLS), Block 12
(`CreditChecker` hermetic contract suite)

## Purpose

Block 34 builds the **real credit primitives** and makes the processing worker's hold/allow decision
reflect real credit state:

1. `grantCredits(...)` — create a `credit_lots` row + its `credit_transactions` grant row.
2. `spendCredits(...)` — atomically spend `amount` across a teacher's lots (included first, then
   oldest-expiring top-ups), writing one `credit_transactions` spend row per lot touched.
   All-or-nothing: over-spend leaves the DB unchanged and returns `{ success: false }`.
3. `realCreditChecker` — the real `CreditChecker` (Block 01 type): `inactive_plan` / `insufficient` /
   `ok` from live plan + lot state. Passes the Block 12 hermetic `CreditChecker` contract suite.
4. **Drop `realCreditChecker` into Block 27's worker** so newly-closed deliveries hold/allow on real
   credit state instead of the always-ok fake.

## Scope decision (load-bearing — read before judging "completeness")

The build order's Block 27 "ok" path describes calling `spendCredits(teacher_id, N, run_id)` at run
creation to **deduct** credits. The committed pipeline did **not** wire that: `start_batch_processing_run`
(migrations 023→024) spends per-answer from a *single* lot via `enqueue_grading_job`, and the
processing-worker handler hardcodes `p_credit_spend_per_answer: 0` (no deduction). Committed Block
27/28 tests seed teachers **without** credits and assert `processing`.

Therefore **Block 34 wires the real *checker* but NOT real *deduction* into the grading pipeline.**
Reasons:

- Turning on deduction means passing a non-zero per-answer cost, which requires the multi-lot spend
  to run inside `start_batch_processing_run` (the only transaction that owns run creation) — a
  modification of **committed** Blocks 27/28 SQL — and would flip every credit-less committed worker
  test from `processing` to `held_insufficient_credits`, cascading test rewrites into committed
  blocks. That is out of Block 34's stated outputs (`packages/credits` + "drop the real checker into
  the worker") and is high blast radius for a `logic` block.
- `spendCredits` is nonetheless **fully built and behaviorally tested standalone** (multi-lot order,
  ledger rows, over-spend → unchanged/`false`, inactive-plan → `false`), ready for the pipeline to
  adopt. Adopting it (non-zero per-answer cost + the run-level spend call inside
  `start_batch_processing_run` + updating committed worker tests to seed credits) is recorded as the
  **explicit follow-up** ("credit-deduction adoption") and is intentionally deferred.

Net: this block makes hold/allow correct for new runs and delivers safe, tested credit primitives,
without destabilising the committed grading pipeline. The deduction switch is a one-line worker
change later, gated on the committed-test updates.

## Source Of Truth

- `design/99999-build-order.md` — Block 34 spec (lines ~1225–1253); transactional-discipline rule
  ("functions like grantCredits/spendCredits accept the caller's transaction, never start their own");
  credit-spend-order convention
- `supabase/migrations/006_payments.sql` — `credit_lots`, `credit_transactions`, `teacher_plan_periods`
  schema + CHECK constraints
- `supabase/migrations/008_queue.sql` — `enqueue_grading_job` (the existing per-answer single-lot
  spend; the model Block 34 generalises to multi-lot)
- `supabase/migrations/013_rls_payments_notify_admin.sql` — credit tables are select-only for
  `authenticated`; all writes are service/RPC
- `packages/grading/tests/contracts/credit-checker-contract.ts` — `runCreditCheckerContract(...)`
  the hermetic suite `realCreditChecker` MUST pass
- `packages/grading/src/fake-credit.ts` — `alwaysOkCreditChecker` (the fake being replaced)
- `apps/worker/src/processing-worker/{handler,run-once,types}.ts` — the injection point
- `docs/ai/compass/billing.md` — credit-spend order, append-only ledgers, "no topup spend while plan
  inactive"

## Drift And Contradictions Resolved

### C1: `origin` enum — `'admin_grant'` (build order) vs `'admin_granted'` (DB)

`grantCredits` input takes `origin: 'included' | 'topup' | 'admin_grant'`, but
`credit_lots.origin` CHECK is `('included','topup','admin_granted')`. **Resolution:** `grantCredits`
maps the API value `'admin_grant'` → DB `'admin_granted'`. `'included'`/`'topup'` pass through.

### C2: `grantCredits` and the origin→reference CHECK constraints

`credit_lots` requires `origin='included' ⇒ teacher_plan_period_id NOT NULL` and `origin='topup' ⇒
purchase_order_id NOT NULL`. The build-order `grantCredits` signature carries `purchase_order_id?` but
no `teacher_plan_period_id`. **Resolution:** the underlying RPC accepts an optional
`p_teacher_plan_period_id` (the TS `grantCredits` exposes it as an optional field beyond the
build-order minimum). Validation in the RPC: `topup` requires `purchase_order_id`; `included` requires
`teacher_plan_period_id`; `admin_granted` requires neither. `credit_lots.expires_at` is `NOT NULL`, so
when `expires_at` is omitted the RPC defaults to `now() + 90 days`. (Note: the Block 33 fulfillment RPC
already creates `included`/`topup` lots inline; `grantCredits` is the standalone path used primarily by
Block 35 admin grants and by tests.)

### C3: Single-lot (committed) vs multi-lot (build order) spend

`enqueue_grading_job` spends from one `p_credit_lot_id`. Block 34's `spendCredits` spends across lots:
**`included` lots first, then all other spendable lots (`topup` + `admin_granted`) by earliest
`expires_at`, then `created_at ASC`, then `id ASC`** (generalising the `compass/billing.md` order so
beta's `admin_granted` lots are spendable too). It writes one `credit_transactions` `spend` row per
lot touched (negative `delta_amount`), sets a lot to `exhausted` when its `remaining_amount` hits 0,
and requires an **active plan** (`SELECT … FOR UPDATE` on `teacher_plan_periods`). This does not
replace `enqueue_grading_job`; it is the run-level primitive the pipeline will adopt later (see scope
decision).

**Ledger linkage:** the spend rows record the run via `reason = 'spend:run:' || p_run_id` and leave
`credit_transactions.batch_processing_run_id` **NULL**. Rationale: this keeps `spend_credits`
standalone-atomic and testable without first materialising a real `batch_processing_runs` row (the FK
is `on delete restrict`); when the pipeline adopts the call inside `start_batch_processing_run`, a
later refinement may set the FK from the real run id. Only active, non-expired lots
(`status='active' AND expires_at > now()`) are eligible to spend.

### C4: `spendCredits` "atomic with the grading-enqueue step" / "never starts its own transaction"

The TS `spendCredits` is a thin wrapper over a single `public.spend_credits(...)` RPC. PostgREST runs
each RPC in its own transaction, so a standalone `spendCredits` call is atomic by itself. When the
pipeline later adopts it, the SQL function is called **inside** `start_batch_processing_run`'s
transaction (it does not `BEGIN`/`COMMIT`), preserving the build order's "caller controls the
transaction boundary" rule. All-or-nothing within one invocation: the function checks total available
≥ amount under lock **before** any write, so an insufficient spend mutates nothing.

### C5: `realCreditChecker` needs a DB client but `CreditChecker` is `(teacherId, required) => …`

**Resolution:** export `createRealCreditChecker(client)` (a factory taking a service Supabase client,
used by tests) **and** a default `realCreditChecker: CreditChecker` that lazily builds a service client
from env. The factory keeps the checker hermetically testable; the default satisfies the Block 01 type
for the worker.

## Public Surface

### `packages/credits/src/index.ts`

```ts
export interface GrantCreditsInput {
  teacher_id: string;
  amount: number;                                   // > 0
  origin: 'included' | 'topup' | 'admin_grant';
  purchase_order_id?: string;                       // required for 'topup'
  teacher_plan_period_id?: string;                  // required for 'included'
  expires_at?: string | null;                       // default now()+90d when omitted
}
export interface GrantCreditsResult { credit_lot_id: string; remaining_amount: number }
export async function grantCredits(input: GrantCreditsInput): Promise<GrantCreditsResult>;

export interface SpendCreditsInput { teacher_id: string; amount: number; run_id: string }
export interface SpendCreditsResult { success: boolean; remaining_total: number }
export async function spendCredits(input: SpendCreditsInput): Promise<SpendCreditsResult>;

// Block 01 CreditChecker. Default uses an env-built service client.
export const realCreditChecker: CreditChecker;
export function createRealCreditChecker(client: ServiceClient): CreditChecker;

// Optional but recommended: a factory variant of the writers for hermetic tests
export function createCredits(client: ServiceClient): {
  grantCredits: typeof grantCredits;
  spendCredits: typeof spendCredits;
};
```

Behavioural contract:

- **`grantCredits`** — inserts one `credit_lots` (status `active`, `granted_amount = remaining_amount =
  amount`) + one `credit_transactions` (`transaction_type='grant'`, `delta_amount=+amount`). Maps
  `admin_grant→admin_granted`. Rejects `amount <= 0`. Enforces the origin→reference rule (C2). Returns
  the new lot id + its `remaining_amount`.
- **`spendCredits`** — `success=false` and **zero writes** when the teacher has no active plan OR total
  available across active, non-expired lots `< amount`. Otherwise deducts across lots in the canonical
  order, writes a spend row per touched lot, and returns `success=true` with the post-spend
  `remaining_total`. `amount = 0` is a no-op success (`remaining_total` = current balance, no rows).
- **`realCreditChecker(teacher_id, required)`** —
  - `inactive_plan` when no `teacher_plan_periods` row is `active` with `started_at <= now < expires_at`
    (regardless of any lot balance — top-ups are unspendable without an active plan).
  - else `insufficient` when total available (active, non-expired lots' `remaining_amount`) `< required`.
  - else `ok`. `required = 0` with an active plan → `ok`. Deterministic for fixed DB state.

### Migration `026_credit_grant_spend.sql`

```sql
public.grant_credit_lot(
  p_teacher_id uuid, p_amount integer, p_origin text,
  p_purchase_order_id uuid default null,
  p_teacher_plan_period_id uuid default null,
  p_expires_at timestamptz default null
) returns table (credit_lot_id uuid, remaining_amount integer)   -- service-only

public.spend_credits(
  p_teacher_id uuid, p_amount integer, p_run_id uuid
) returns table (success boolean, remaining_total integer)        -- service-only
```

Both `security definer`, `set search_path = ''`, `revoke all from public, anon, authenticated`,
`grant execute to service_role`. `grant_credit_lot` raises on `amount<=0` (`P3401`) and on a missing
required reference (`P3402`). `spend_credits` raises only on `amount<0` (`P3403`); insufficient/inactive
return `success=false` (not a raise) so the caller can branch. **No table is created** (all exist since
006) → migration 026 adds a `(no tables — …)` nav row to `block-status.md`.

### Worker wiring (`apps/worker/src/processing-worker/run-once.ts`)

Replace the `defaultCreditChecker` (`async () => "ok"`) with `realCreditChecker` from
`@bujhchi/credits`. **No other change:** the handler still passes `p_credit_spend_per_answer: 0`
(deduction adoption is the documented follow-up). The injectable `deps.creditChecker` seam stays, so
existing worker tests keep supplying their own fake and are unaffected.

## Failure Taxonomy

| code / result | surface | caller_fault | retryable | behavioral_description | do_not_leak |
|---|---|---|---|---|---|
| `success:false` (insufficient) | `spendCredits` | yes | yes (after top-up) | Active plan but balance < amount, OR no active plan. Zero writes; `remaining_total` = unchanged balance. | other teachers' balances |
| `P3401` grant amount | `grantCredits` | yes | no | `amount <= 0`. No write. | — |
| `P3402` grant reference | `grantCredits` | yes | no | `topup` without `purchase_order_id`, or `included` without `teacher_plan_period_id`. No write. | — |
| `P3403` spend amount | `spendCredits` | yes | no | `amount < 0`. No write. | — |
| `inactive_plan` / `insufficient` | `realCreditChecker` | no | yes | Real plan/lot state. Read-only. | other teachers' state |

## Validation

```powershell
pnpm exec supabase db reset --workdir .     # apply 026 cleanly
pnpm db:types
pnpm --filter @bujhchi/db typecheck
pnpm --filter @bujhchi/credits test          # credits behavioral suite (hidden from implementer)
pnpm --filter @bujhchi/grading test          # CreditChecker hermetic contract still green
pnpm --filter apps-worker test               # worker unaffected (injected fake checkers)
pnpm typecheck
pnpm rls:11
pnpm check:docs
git diff --check
```

**Skipped (state exactly in the report):** none expected (all hermetic against local Postgres).

## Test plan → "Done when" mapping

Build-order done-when: *"held runs from Block 27 now correctly reflect real credit state; topping up a
held teacher transitions the held run to processing on retry; spending more than available leaves the
DB unchanged and returns `{ success: false }`."*

1. **realCreditChecker reflects state** *(chain)* — teacher with active plan + N credits → `ok` for
   `required<=N`, `insufficient` for `required>N`; teacher with credits but **expired** plan →
   `inactive_plan`. ✅ "reflect real credit state."
2. **Worker holds on real state** *(chain)* — closed delivery, teacher with no active plan → processing
   worker (wired with `realCreditChecker`) → run `held_inactive_plan`; teacher with active plan but
   too few credits → `held_insufficient_credits`; teacher with enough → `processing`. ✅
3. **Top-up flips checker/new run to ok** *(chain)* — held-causing teacher → `grantCredits` enough →
   `realCreditChecker` now `ok` → a freshly-closed delivery → `processing`. ✅ (the *new-run* reading of
   "transitions … on retry"; re-driving an already-`held` run is the deduction-adoption follow-up).
4. **spendCredits over-spend is inert** *(chain)* — `spendCredits(amount > balance)` → `{success:false}`;
   a subsequent `realCreditChecker`/balance read shows the **unchanged** balance; no `credit_transactions`
   spend rows. ✅ verbatim done-when.
5. **spendCredits multi-lot order** *(chain)* — included lot + two top-up lots (different expiries);
   spend that crosses lots drains **included first, then the earlier-expiring top-up**; one spend row per
   touched lot; lot hitting 0 → `exhausted`. ✅
6. **spendCredits needs an active plan** — no active plan → `{success:false}`, zero writes (top-ups
   unspendable without a plan). ✅
7. **grantCredits round-trips** — `topup` (with order) and `admin_grant` (mapped to `admin_granted`)
   each insert a lot + grant row; `realCreditChecker` reflects the increase. ✅
8. **Block 12 hermetic suite** — `runCreditCheckerContract("realCreditChecker", checker, {...})` passes
   against seeded states (ok / insufficient / boundary 0 / MAX_SAFE_INTEGER). ✅ (hermetic-fake parity)

## Stop Conditions

- Need to modify `start_batch_processing_run` / `enqueue_grading_job` / committed Block 27/28 tests
  (that is the deferred deduction-adoption, out of scope — escalate to Monir).
- A spend path that can leave a partial deduction (must be all-or-nothing).
- Any client-role write grant to credit tables (must stay service/RPC-only).
- Diff sprawls beyond the allowed paths.

## Allowed paths

- `supabase/migrations/026_credit_grant_spend.sql` (new)
- `packages/db/src/types.ts` (regenerated)
- `packages/credits/**` (new package: `package.json`, `tsconfig.json`, `src/index.ts`, internal files)
- `apps/worker/src/processing-worker/run-once.ts` (swap default checker)
- `apps/worker/package.json` (+`@bujhchi/credits` dependency if the worker imports it directly)
- `pnpm-lock.yaml` / workspace wiring as required by the new package
- `packages/credits/tests/**` — **authored by the conductor, hidden from the implementer**
- docs/registry updates after acceptance

## Role separation (Rigorous + blinded tests)

- This document is the **contract/spec pack** (Opus). The **behavioral tests are authored separately by
  the conductor and are never shown to the implementer** — the implementer builds strictly from this
  contract and learns only: which tests passed, which failed, and a scrubbed description of each failure
  (no test source, no assertion literals, honoring `do_not_leak`).
- The implementer must not read `packages/credits/tests/**` or any `*.test.*` for this block.
- Independent Kimi spec+diff review is owed before acceptance (non-viable in-env; substitute is the
  `adversarial-reviewer` pass). Monir is the final approver. No commit without Monir's explicit ask.
