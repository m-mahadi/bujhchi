# Block 16 — Batch create + join code — Mini-Spec

owner: Monir
mode: 🟡 Standard (Opus-planned per Blocks 14–18 handoff override)
depends_on: Block 10 (classroom RLS + helpers), Block 13 (auth APIs + idempotency cache), Block 14 (web Bearer session patterns)
last_planned: 2026-06-01
status: complete
last_verified: 2026-06-01 @ block-16-acceptance

> Planning artifact for Cursor Composer 2.5. 🟡 Standard requires this mini-spec **plus the error table** (§2) and one OpenCode Kimi adversarial review pass before acceptance. See `docs/workflows/cursor-handoff-blocks-14-18.md`. Do not weaken Block 10 RLS and do not put any service-role key in client UI.

---

## 0. Planning trap resolved — join code length (READ FIRST)

**Conflict:** `design/99999-build-order.md` (Block 16 output contract, line ~699, and line ~1563) specifies an **8-char** join code. The shipped schema `supabase/migrations/002_classroom.sql` enforces **10 chars**: `batches_join_code_format_check` = `^[BCDFGHJKMNPQRSTVWXYZ2-9]{10}$`. The compass `docs/ai/compass/classrooms.md`, contracts `JOIN_CODE_PATTERN`, and Block 12 seeds all assume 10.

**Decision: KEEP 10 chars. No length migration. Update the build-order docs to say 10.**

Rationale:
1. **Higher entropy, not lower.** The unambiguous alphabet is 28 chars (`BCDFGHJKMNPQRSTVWXYZ` + `2-9`; excludes vowels and `0/O/1/I/L`). 10 chars = log2(28¹⁰) ≈ **48.1 bits** (28¹⁰ ≈ 2.96 × 10¹⁴); 8 chars ≈ **38.5 bits** (28⁸ ≈ 3.78 × 10¹¹). The build-order "8 not 6" note was a *hardening-up* from an earlier weaker design; 10 is hardened further. Moving 10→8 is a **security downgrade** with no functional benefit.
2. **No clean backward-compatible 10→8 migration exists.** A strict `{8}` CHECK would be violated by every existing 10-char row (dev + Block 12 seeds), so the migration would have to either regenerate live codes (breaking any code teachers have already shared) or relax to `{8,10}` — which makes "the join code is 8 chars" false for existing batches and defeats the point. Neither is acceptable for a 🟡 Standard block.
3. **Don't reopen a 🔴 Rigorous table.** `batches` is governed by Block 10 RLS (validated 🏁). Block 16 must not alter its constraints without strong cause. There is none: 10 chars works end-to-end.
4. **Honors the stop-condition.** The block constraint is "stop if the existing schema cannot satisfy the selected code length without a migration." By selecting 10, the schema satisfies it with **zero** new schema for length. Migration `015` (below) adds only *functions* (generation + rotate RPC), not column/constraint changes to `batches`.

**Action required at acceptance:** edit `design/99999-build-order.md` so Block 16's `CreateBatchResponse.join_code` comment and the line-~1563 summary read **10-char** (not 8). This is a docs-only correction listed in §8. It must be approved by Monir because it overrides the build-order source of truth.

**Migration added by this block:** `supabase/migrations/015_batch_join_code_rpc.sql` — adds `private.generate_join_code()` (10-char generator) and `public.teacher_rotate_batch_join_code(uuid)` (rotate RPC). **No change to the `batches` table, its `join_code` column, the `UNIQUE(join_code)` constraint, the format CHECK, or any Block 10 policy.**

---

## 1. Mini-spec

**What:** Two authenticated **teacher** API endpoints for owning and rotating a batch's student join code.
- `POST /api/v1/batches` — create a batch and allocate a collision-checked, unambiguous, 10-char join code.
- `POST /api/v1/batches/:id/regenerate-join-code` — for the owning teacher, invalidate the current code immediately and issue a fresh one; auto-reject that batch's outstanding `requested` enrollments.

Both endpoints are teacher-only (active plan required), Bearer-authenticated, idempotent, and rate limited. RLS from Block 10 is the authority on ownership and active-plan gating; app code does not re-implement those checks.

**Input:**
```ts
// POST /api/v1/batches            (Authorization: Bearer <teacher JWT>, Idempotency-Key required)
interface CreateBatchRequest { name: string; subject: string; description?: string }

// POST /api/v1/batches/:id/regenerate-join-code  (Authorization: Bearer <teacher JWT>, Idempotency-Key required)
// :id is the batch UUID. No request body.
```
Validation (Zod, `packages/contracts/src/classrooms.ts`): `name` 1–120 chars, `subject` 1–80 chars, `description` optional ≤2000 chars; all trimmed; unknown keys stripped.

**Output:**
```ts
// 201 Created
interface CreateBatchResponse {
  batch_id: string;
  join_code: string;            // 10-char, alphabet [BCDFGHJKMNPQRSTVWXYZ2-9]
  name: string;
  subject: string;
  description: string | null;
}

// 200 OK
interface RegenerateJoinCodeResponse {
  batch_id: string;
  join_code: string;                  // new code; never equals the old code
  join_code_rotated_at: string;       // ISO 8601 UTC
  rejected_enrollment_count: number;  // pending 'requested' enrollments auto-rejected by the rotation
}
```
Response is the bare resource (no `{data}` wrapper). Every response carries `X-Request-Id` and the `X-RateLimit-*` headers; 429 also carries `Retry-After`.

**Decisions baked into the contract:**
- **No `join_code_expires_at` / 30-day expiry.** The build-order draft listed an expiry field; the schema has no such column and there is no cron/extend mechanism. **Code expiry is out of scope for Block 16** (non-goal §4). The explicit invalidation path is *regenerate*. `join_code_rotated_at` (already on `batches`) records the last rotation.
- **Overwrite-in-place rotation, no revoked-code history.** Regenerate overwrites `batches.join_code` and sets `join_code_rotated_at`. Old codes are not retained, so the existing plain `UNIQUE(join_code)` is correct and the build-order's `UNIQUE(join_code) WHERE revoked_at IS NULL` partial-index idea is **not** implemented (no `revoked_at` column is added). Because the old value no longer exists in any row, a Block 17 join attempt with the old code resolves to "not found" automatically.
- **Auto-reject pending requests on regenerate = YES.** The rotate RPC flips every `status='requested'` enrollment on that batch to `rejected` (sets `responded_at`, `rejected_at`) in the same transaction and returns the count. Nuance to document: enrollments are keyed to `batch_id`, **not** to the join code, so the schema cannot reject "only requests that used the old code" — it rejects *all* pending requests for the batch. This is the intended clean-slate behavior when rotating a leaked code; the teacher re-accepts legitimate re-requests via Block 17.

**Done when (acceptance):**
1. A teacher with an active plan `POST /api/v1/batches` → **201** with a 10-char `join_code` matching `JOIN_CODE_PATTERN`; the batch is readable by the owner via RLS.
2. Join code is 10 chars from the unambiguous alphabet only (no `0/O/1/I/L`, no vowels).
3. **RLS isolation:** a different teacher cannot read the created batch (authed select returns `[]`, not an error).
4. Unauthenticated → **401**; authenticated student → **403**; teacher **without** an active plan → **403** (RLS insert policy denies; surfaced as `FORBIDDEN`).
5. Missing/invalid `Idempotency-Key` → **400**; same key + same body replays the original response; same key + different body → **422**.
6. Regenerate by the owning teacher → **200**; new `join_code` ≠ old; the old code is no longer found in `batches` (Block 17 join with old code will 404); pending `requested` enrollments on the batch are now `rejected` and `rejected_enrollment_count` reflects the number flipped.
7. Regenerate on a batch the caller does not own / does not exist → **404** (`BATCH_NOT_FOUND`); regenerate by non-teacher/unauth → **403/401**.
8. Collision is handled: the generator retries on `UNIQUE` violation; only after exhausting `MAX_JOIN_CODE_ATTEMPTS` (10) does it return **503** `JOIN_CODE_GENERATION_FAILED`.
9. Local validation commands (§7) pass, including the Block 16 vitest and `pnpm check:docs`.

---

## 2. Error table (Failure Taxonomy)

Every 4xx/5xx uses the standard envelope `{ error: { code, message, request_id, details? } }`. `code` is SCREAMING_SNAKE from `apps/web/src/lib/api/errors.ts`.

| HTTP | code | When | caller_fault | retryable | Notes / do_not_leak |
|---|---|---|---|---|---|
| 400 | `VALIDATION_FAILED` | Body fails Zod (missing/empty `name`/`subject`, over length). Create only. | yes | no (until body fixed) | `details[]` lists field errors. Never echo raw DB errors. |
| 400 | `IDEMPOTENCY_KEY_REQUIRED` | `Idempotency-Key` header missing or syntactically invalid (len 8–200, printable ASCII). | yes | no (resend **with** a valid key) | Same code for missing and malformed. |
| 401 | `UNAUTHORIZED` | No/empty Bearer token, or token resolves to no app role. | yes | yes (after re-auth) | Do not leak token contents or whether the email exists. |
| 403 | `FORBIDDEN` | Authenticated but not a teacher, or teacher **without active plan** (RLS insert/RPC denies, errcode `42501`). | yes | no (until plan active / correct role) | Message: "Only teachers with an active plan can manage batches." Do not reveal batch existence to non-owners here. |
| 404 | `BATCH_NOT_FOUND` | Regenerate target does not exist **or** is not owned by the caller **or** is not `active`. Mapped from RPC `42501`/"batch not found". | yes | no | Ownership failures are deliberately reported as 404, not 403, to avoid leaking existence of other teachers' batches. |
| 409 | `IDEMPOTENCY_IN_PROGRESS` | A request with the same key is still `in_flight`. | no | yes (after `Retry-After: 1`) | Concurrency, not a permanent error. |
| 422 | `IDEMPOTENCY_KEY_REUSED` | Same key replayed with a **different** request body hash. | yes | no (use a fresh key) | Prevents replaying a cached response for a different request. |
| 429 | `RATE_LIMIT_EXCEEDED` | Per-IP limit exceeded (create 30/min, regenerate 20/min). | yes | yes (after `Retry-After`) | Standard envelope + `Retry-After`, `X-RateLimit-*`. |
| 503 | `JOIN_CODE_GENERATION_FAILED` | `MAX_JOIN_CODE_ATTEMPTS` (10) collisions exhausted (create) or RPC "could not generate unique join code" (regenerate). | no | yes (retry the request) | Astronomically unlikely at 48-bit entropy; indicates exhaustion/contention, transient. |
| 500 | `INTERNAL_ERROR` | Unexpected throw (DB down, malformed RPC result, etc.). | no | yes | Generic message only — never surface stack traces, SQL, or env values. |

Failed terminal responses (non-retryable 4xx and 503/500 written via `finishIdempotentRequest(..., "failed", ...)`) are cached under the idempotency key so a same-key replay returns the same outcome rather than re-executing. Pre-idempotency failures (401/403 auth, 429 rate limit, 400 missing-key) happen *before* the idempotency begin and are not cached.

---

## 3. Allowed paths

Composer may create/edit **only** these. Everything else — especially Block 10 migrations, `enrollments` schema, and any join/accept endpoint — is out of scope.

```
packages/contracts/src/classrooms.ts                    # CreateBatchRequest/Response, RegenerateJoinCodeResponse, Zod parse, JOIN_CODE_PATTERN(=10)
packages/contracts/src/index.ts                         # re-export classrooms contracts

apps/web/src/lib/api/errors.ts                          # add BATCH_NOT_FOUND, JOIN_CODE_GENERATION_FAILED codes (already present)
apps/web/src/lib/classrooms/join-code.ts                # generateJoinCode() + isValidJoinCode() (app-side, create path)
apps/web/src/lib/classrooms/batches.ts                  # handleCreateBatch / handleRegenerateJoinCode + helpers
apps/web/src/app/api/v1/batches/route.ts                # POST → handleCreateBatch
apps/web/src/app/api/v1/batches/[id]/regenerate-join-code/route.ts  # POST → handleRegenerateJoinCode

supabase/migrations/015_batch_join_code_rpc.sql         # private.generate_join_code(), public.teacher_rotate_batch_join_code() — FUNCTIONS ONLY

apps/web/tests/batches.test.ts                          # Block 16 behavioral tests (real Supabase Auth JWT clients)
```

Reuse without modifying: `apps/web/src/lib/api/http.ts`, `idempotency.ts`, `rate-limit.ts`, `supabase.ts`, `require-bearer-session.ts`, and all Block 10 helpers/policies. A teacher-home "create batch" UI button may be wired in `apps/web/src/app/teacher/home/**` / `apps/web/src/components/**` if desired, but UI is **not** required for Block 16 acceptance (the contract is the API).

Docs edited **after** acceptance are listed in §8 (those edits are expected and allowed).

---

## 4. Non-goals

Do **not** build, touch, or pre-stage:

- **Student join, teacher accept/reject, enrollment events** — Block 17 (`POST /api/v1/enrollments/join`, `:id/accept`, `:id/reject`). This block must not add a join endpoint or mutate enrollments outside the rotate RPC's auto-reject.
- **Wrong-code rate limiting + `join_attempt_audit_log` + global limiter / 1s delay** — these are **Block 17** (join attempts). Block 16 owns only create/regenerate rate limits (per-IP). Do not create `join_attempt_audit_log` here.
- **Late-join submission backfill** — Block 18.
- **Join-code expiry / "teacher can extend"** — dropped from V1 (see §1). No `join_code_expires_at` column, no cron, no extend endpoint.
- **Revoked-code history / partial unique index / `revoked_at` column** — not implemented; rotation overwrites in place.
- **Batch list/detail/update/archive endpoints** — teacher home reads batches directly via RLS (Block 14). No new read endpoint here.
- **Any change to `batches`/`enrollments` table structure, constraints, or Block 10 RLS policies.** Migration 015 adds functions only.
- **Service-role key in any client/UI surface.** Service-role client is server-only (`createServiceSupabaseClient`) and used solely for the idempotency cache; the user JWT client performs the RLS-governed insert and RPC.

---

## 5. Auth / RLS assumptions

- **Bearer JWT, not cookies.** API routes authenticate via `Authorization: Bearer <jwt>` using `requireBearerTeacherSession` (allows roles `teacher`, `admin`; resolves `teachers.id`). Unauthorized → 401, wrong role / no teacher profile → 403. An admin without a teacher profile cannot create/rotate (→ 403) since the helper requires a `teachers` row.
- **RLS is the authority** (Block 10, do not weaken):
  - Create uses the **user JWT client** to `INSERT` into `batches`. The Block 10 policy *"active plan teachers insert own batches"* enforces `teacher_id = current_teacher_id()`, `status='active'`, and `teacher_has_active_plan(teacher_id)`. A blocked insert returns Postgres `42501`, mapped to **403 FORBIDDEN**. App code does **not** duplicate the active-plan check.
  - Regenerate calls `public.teacher_rotate_batch_join_code(p_batch_id)` (SECURITY DEFINER) on the **user JWT client**. The RPC re-derives `current_teacher_id()`, requires `teacher_has_active_plan`, and selects the batch `FOR UPDATE` constrained to `teacher_id = caller AND status='active'`. Not-owner / not-found / inactive all raise `42501`, mapped to **404 BATCH_NOT_FOUND** (existence-hiding). Plan-inactive raises a distinct message mapped to **403 FORBIDDEN**.
  - Cross-teacher read isolation is the existing Block 10 select policy; acceptance test 3 asserts it.
- **Service-role client** (`createServiceSupabaseClient`) is used **only** for the `idempotency_keys` cache (begin/finish), which has no authenticated direct access by design (admin compass). It never performs the batch insert or rotate.
- **Enrollment mutation boundary preserved:** the only enrollment writes in this block happen *inside* `teacher_rotate_batch_join_code` (a controlled SECURITY DEFINER RPC) — consistent with the classrooms rule that enrollment transitions are RPC/service-controlled, never direct client UPDATE.

---

## 6. Idempotency decision

Both endpoints are **state-changing POSTs that require `Idempotency-Key`** (per API conventions: batch creation is on the required list). Naturally-idempotent resource-id transitions (accept/reject) are Block 17's concern, not this block.

| Route | Scope | Body hash | Success resource |
|---|---|---|---|
| `POST /api/v1/batches` | `POST:/api/v1/batches` | parsed body | `batches` + batch id |
| `POST /api/v1/batches/:id/regenerate-join-code` | `POST:/api/v1/batches/{batchId}/regenerate-join-code` | `{}` (no body) | `batches` + batch id |

- **Batch-scoped regenerate key** so a key replayed for one batch can't satisfy another. Same key + different hash → 422 `IDEMPOTENCY_KEY_REUSED`.
- **Lifecycle:** `beginIdempotentRequest` inserts `in_flight`; on completion `finishIdempotentRequest` stores the terminal status + response (`succeeded` or `failed`) for 24h. Replays return the cached status+body verbatim. Concurrent same-key → 409 `IDEMPOTENCY_IN_PROGRESS` with `Retry-After: 1`.
- **Why regenerate is idempotent too:** rotation is **not** naturally idempotent — calling it twice mints two codes and rejects two waves of requests. The key guarantees a retried network call returns the first rotation's result instead of rotating again.
- **Accepted V1 caveat (document, do not fix here):** the idempotency cache write happens *after* the RPC commits. A crash between RPC commit and `finishIdempotentRequest` leaves the key `in_flight` (caller sees 409 until the 24h TTL expires) even though the rotation already succeeded. Making the RPC + cache write one transaction is out of scope for Block 16.

---

## 7. Validation commands (PowerShell, from `D:\bujhchi`)

Local Supabase must be running (`pnpm db:start`, Docker up). Apply migration `015` with a reset.

```powershell
pnpm exec supabase db reset --workdir .   # re-applies all migrations incl. 015
pnpm db:types                              # regen generated types (rotate RPC signature)

# Block 16 API tests (real Supabase Auth JWT clients) — primary gate
$status = pnpm exec supabase status -o json | ConvertFrom-Json
$env:SUPABASE_SERVICE_ROLE_KEY = $status.SERVICE_ROLE_KEY
$env:SUPABASE_ANON_KEY = $status.ANON_KEY
$env:NEXT_PUBLIC_SUPABASE_URL = $status.API_URL
$env:NEXT_PUBLIC_SUPABASE_ANON_KEY = $status.ANON_KEY
pnpm --filter apps-web test                # includes apps/web/tests/batches.test.ts

# Regression + repo-wide gates
pnpm rls:10                                # Block 10 classroom RLS unchanged (regression guard)
pnpm typecheck
pnpm --filter @bujhchi/db typecheck
pnpm check:docs                            # doc-drift checker — must stay green after §8 edits
git diff --check
```

RLS note: this block adds **no** RLS policies, so the Block 10/11 RLS harnesses are not *extended* — `pnpm rls:10` is run only as a regression guard that migration 015 didn't disturb classroom policies. Cross-teacher isolation for the new endpoints is asserted by `batches.test.ts` (acceptance test 3) using two real teacher JWTs. If migration 015 is changed in a way that touches policies, that is out of scope — escalate.

---

## 8. Docs / registry updates after acceptance

- `design/99999-build-order.md` — **correct the join-code length to 10** in the Block 16 `CreateBatchResponse` comment and the line-~1563 summary; remove/adjust the `join_code_expires_at` expiry line and the `UNIQUE(join_code) WHERE revoked_at IS NULL` reference to reflect overwrite-in-place. (Overrides source-of-truth — requires Monir's sign-off.)
- `docs/ai/block-status.md` — flip Block 16 to 🏁 with key output (`POST /api/v1/batches`, `POST /api/v1/batches/:id/regenerate-join-code`, migration `015`); add `015_batch_join_code_rpc.sql` to the migrations table (functions-only row) and the Functions/triggers list; move "Current position" to Block 17.
- `AGENTS.md` — update current-state to record Block 16 complete and set Next = Block 17; ensure a Block 16 validation line exists.
- `docs/ai/compass/classrooms.md` — bump `last_verified` to `@ block-16`; under `public_surface` add the two endpoints, `private.generate_join_code()`, and `public.teacher_rotate_batch_join_code()`; confirm the 10-char note; record the rotation auto-reject behavior and that codes do not expire.
- `docs/ai/consumer-registry.yaml` — register new stable surfaces: `api:POST /api/v1/batches`, `api:POST /api/v1/batches/:id/regenerate-join-code`, `db:generate_join_code`, `db:teacher_rotate_batch_join_code`; list Block 17 (join flow) and Block 14 teacher home as consumers. Bump the header "Last updated".
- `apps/web/README.md`, `packages/db/README.md` if their documented surfaces changed.
- Run `pnpm check:docs` green.

Do **not** commit unless Monir explicitly asks.

---

## 9. RPC: `teacher_rotate_batch_join_code` (behavioral summary)

1. Resolve `private.current_teacher_id()`; null → raise `42501` ("teacher is not authorized").
2. Require `private.teacher_has_active_plan(teacher_id)`; false → raise `42501` ("teacher plan is not active") → maps to **403**.
3. `SELECT ... FOR UPDATE` the batch where `id = p_batch_id AND teacher_id = caller AND status='active'`; not found → raise `42501` ("batch not found") → maps to **404**.
4. `UPDATE enrollments SET status='rejected', responded_at=now(), rejected_at=now() WHERE batch_id=p_batch_id AND status='requested'`; capture row count.
5. Loop up to 10 times: `generate_join_code()` → if `new_code = current join_code`, retry without counting as success → else `UPDATE batches SET join_code=new, join_code_rotated_at=now()`; on `unique_violation` retry; on success return. Exhaustion → raise → maps to **503**.
6. Return `(batch_id, join_code, join_code_rotated_at, rejected_enrollment_count)`.

---

## 10. Implementer / reviewer notes

- **Two generators, one alphabet.** Create generates the code in app code (`generateJoinCode`, `node:crypto.randomInt`) and relies on `INSERT ... UNIQUE` + retry for collision safety; regenerate generates inside the RPC (`private.generate_join_code`, `gen_random_bytes`) with an in-RPC retry loop. Both must produce exactly `JOIN_CODE_PATTERN` (10 chars, 28-char alphabet). Keep the alphabet string identical in all three places (contract regex, app generator, SQL function).
- **Existence-hiding:** map all RPC ownership/not-found/inactive-batch failures to 404, never 403-with-detail that confirms another teacher's batch exists.
- **No raw error leakage:** the top-level `try/catch` returns generic `INTERNAL_ERROR`; `mapRpcError` matches on message substrings — keep those matches in sync with the RPC's `raise exception` strings.
- **Kimi review focus (Safety pass):** (1) can a non-owner or expired-plan teacher rotate a code? (2) does a same-key replay ever mint a second code or double-reject? (3) is the service-role client ever used for the RLS-governed insert/RPC? (4) does any error path echo SQL/token/email? (5) is the 10-char decision consistently reflected (contract, app, SQL, tests, docs)?
