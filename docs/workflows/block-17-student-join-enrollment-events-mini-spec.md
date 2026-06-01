# Block 17 — Student join + teacher accept/reject + enrollment events — Mini-Spec

owner: Monir
mode: 🟡 Standard (Opus-planned per Blocks 14–18 handoff override)
depends_on: Block 10 (classroom RLS + helpers + `teacher_set_enrollment_status`), Block 13 (auth APIs + idempotency cache + `create_signup_identity`), Block 16 (batch create + join code), Block 09 (pgmq `enrollment_events` queue)
last_planned: 2026-06-01
status: complete
last_verified: 2026-06-01 @ block-17-acceptance

> Planning artifact for Cursor Composer 2.5. 🟡 Standard requires this mini-spec **plus the error table** (§2) and one OpenCode Kimi adversarial review pass before acceptance. See `docs/workflows/cursor-handoff-blocks-14-18.md`. Do not weaken Block 10 RLS, do not modify the Block 10 `teacher_set_enrollment_status` RPC, and do not put any service-role key in client UI. This block adds **functions only** (migration `016`) — no table, constraint, or policy changes.

---

## 0. Planning traps resolved (READ FIRST)

Three conflicts surfaced between the requested feature and the shipped schema/RLS. Each is resolved here before implementation.

### Trap A — A student cannot read `batches` by `join_code` before enrolling (RLS select gap)

The Block 10 select policy on `public.batches` (`010_rls_classroom.sql:87`) allows a row to be read only when the caller is the owning teacher, an admin, or a student for whom `private.student_is_or_was_in_batch(...)` is true. A student who only holds a `join_code` and is **not yet enrolled** therefore reads **`[]`** for that batch under their own JWT. A direct client-side `select id from batches where join_code = ?` from the student's JWT client **cannot work**.

**Decision: join must go through a new `SECURITY DEFINER` RPC** (`public.student_join_batch_by_code`). The RPC resolves the code, performs the one-row-per-(student,batch) upsert/reactivation atomically, and returns `batch_name` + `teacher_name` (which the student also could not read directly pre-enrollment). The existing Block 10 student insert policy (`students insert own requested enrollment for active batch`) is **left untouched** — it stays as the RLS expression of "a student may request to join an active batch," but it is insufficient on its own for join-by-code (the student still cannot discover `batch_id`). We do not weaken or relax it.

### Trap B — `teacher_set_enrollment_status` does not enqueue the event, and modifying it breaks Block 10 tests

The Block 10 accept/reject RPC `public.teacher_set_enrollment_status(uuid, text)` (`010_rls_classroom.sql:144`):
- returns a bare `public.enrollments` rowtype (no `student_name`),
- **raises** `errcode 22023` on any non-`requested` enrollment (`only requested enrollments can be answered`),
- does **not** publish `EnrollmentActivatedEvent` to the `enrollment_events` queue.

`packages/db/tests/rls.mjs` is a registered consumer (`consumer-registry.yaml:295`) that asserts exactly this return shape and raise-on-non-requested behavior. Adding queue side-effects, changing the return type to include `student_name`, or softening the raise into an idempotent replay would all break that 🔴-tested contract.

**Decision: add a new Block 17 RPC `public.teacher_respond_to_enrollment(p_enrollment_id uuid, p_action text)` — do NOT modify `teacher_set_enrollment_status`.** The new RPC is the API-facing superset:
- same guards (active teacher, active plan, owns the batch, batch active),
- **idempotent replay** (already-`active` for accept / already-`rejected` for reject → return current state, **no** second event),
- **atomic enqueue** of `EnrollmentActivatedEvent` inside the same transaction on a genuine `requested → active` transition,
- returns `student_name`.

`teacher_set_enrollment_status` remains the minimal, RLS-tested primitive and is **not called** by the new RPC (its raise-on-non-requested behavior is incompatible with the idempotent-replay requirement). This keeps both Block 10's test green and Block 17's contract clean. See §9 for the behavioral summary.

### Trap C — May a `rejected` (or `left`) enrollment return to `requested` via student re-join?

The constraint says a rejected enrollment "must not become active without explicit reapply" and leaves the rejected→requested behavior to be decided explicitly. The schema is opinionated: `enrollments_student_batch_unique` (`002_classroom.sql:58`) plus the table comment *"reactivate on rejoin, do not create a second row"* and the classrooms compass *"the existing row's status flips back to `requested` via RPC — a second row is never inserted."*

**Decision: student re-join is the explicit reapply path. `rejected → requested` and `left → requested` are allowed via `student_join_batch_by_code`; `removed → *` is NOT.** Re-join only ever sets `requested` (never `active`) — the teacher must still accept — so "must not become active without explicit reapply" holds. This does **not** contradict the build-order Block 17 done-when *"rejected enrollment stays rejected and cannot transition"*: that clause governs the **teacher** accept/reject endpoint (a teacher cannot resurrect a rejected row), which we honor — only the **student**, by re-entering the code, can move their own `rejected`/`left` row back to `requested` for reconsideration. A `removed` row (teacher-initiated removal, possibly with `with_access_revoked`) cannot be self-rejoined → `409 ENROLLMENT_REMOVED`. `active` → `409 ALREADY_ENROLLED`. Full matrix in §1 and §9.

**Migration added by this block:** `supabase/migrations/016_enrollment_join_respond_rpc.sql` — adds `public.student_join_batch_by_code(text)` and `public.teacher_respond_to_enrollment(uuid, text)` (**functions only**). It writes to `public.admin_audit_logs` (invalid-code attempts) and calls `pgmq.send('enrollment_events', ...)`, both from inside `SECURITY DEFINER` functions. **No change** to `batches`/`enrollments` tables, their constraints, the `enrollment_events` queue definition, or any Block 10/11/13 policy or RPC.

---

## 1. Mini-spec

**What:** Three Bearer-authenticated enrollment endpoints completing the join handshake between students and teachers.
- `POST /api/v1/enrollments/join` — an authenticated **student** submits a `join_code` and requests membership in the matching active batch.
- `POST /api/v1/enrollments/:id/accept` — the **owning active-plan teacher** activates a `requested` enrollment; publishes exactly one `EnrollmentActivatedEvent`.
- `POST /api/v1/enrollments/:id/reject` — the **owning active-plan teacher** rejects a `requested` enrollment; publishes no event.

All three are Bearer-authenticated, rate limited, and **naturally idempotent** (no `Idempotency-Key` header — see §6). RLS + the two new `SECURITY DEFINER` RPCs are the authority on ownership, role, active-plan gating, and the one-row-per-(student,batch) invariant; app code does not re-implement those checks.

**Input:**
```ts
// POST /api/v1/enrollments/join          (Authorization: Bearer <student JWT>)
interface JoinBatchRequest { join_code: string }   // trimmed + upper-cased, then must match JOIN_CODE_PATTERN

// POST /api/v1/enrollments/:id/accept     (Authorization: Bearer <teacher JWT>)   — no body
// POST /api/v1/enrollments/:id/reject     (Authorization: Bearer <teacher JWT>)   — no body
// :id is the enrollment UUID.
```
Validation (Zod, `packages/contracts/src/classrooms.ts`): `join_code` is trimmed, upper-cased, then validated against `JOIN_CODE_PATTERN` (`^[BCDFGHJKMNPQRSTVWXYZ2-9]{10}$`). A **malformed** code (wrong length/charset) → `400 VALIDATION_FAILED` and never reaches the RPC (no audit row, no rate-limit consumption distinction). Only a **well-formed but non-existent** code reaches the RPC and is treated as a wrong-code attempt (§1 wrong-code handling). `:id` route params are validated as UUIDs; a non-UUID → `400 VALIDATION_FAILED`.

**Output:**
```ts
// POST /api/v1/enrollments/join — 200 OK   (new request OR idempotent replay of an existing requested row)
interface JoinBatchResponse {
  enrollment_id: string;
  batch_name: string;
  teacher_name: string;
  status: "requested";
}

// POST /api/v1/enrollments/:id/accept — 200 OK
// POST /api/v1/enrollments/:id/reject — 200 OK
interface EnrollmentActionResponse {
  enrollment_id: string;
  status: "active" | "rejected";
  student_name: string;
}
```
Responses are the bare resource (no `{data}` wrapper). Every response carries `X-Request-Id` and the `X-RateLimit-*` headers; 429 also carries `Retry-After`.

**Decisions baked into the contract:**
- **Join always yields `requested`, never `active`.** A successful join (new, idempotent replay of a `requested` row, or reapply of a `rejected`/`left` row) returns `status: "requested"`. Activation is exclusively the teacher's `accept`. This is why `JoinBatchResponse.status` is the literal `"requested"`.
- **`200 OK` for all join successes (no `201`).** New and replay return identical bodies; the enrollment request is not a durable client-owned resource and the flow is state-machine idempotent (UNIQUE + status guard), so we deliberately do not distinguish created-vs-existing with `201`. Keeps retries clean.
- **Join status matrix** (existing row for this `(student_id, batch_id)`):

  | Existing status | Join action | HTTP |
  |---|---|---|
  | _(none)_ | insert `requested`, set `requested_at` | 200 `status=requested` |
  | `requested` | no-op idempotent replay | 200 `status=requested` |
  | `rejected` | reapply → `requested` (reset `requested_at`, clear `rejected_at`/`responded_at`) | 200 `status=requested` |
  | `left` | reapply → `requested` (reset `requested_at`, clear `left_at`) | 200 `status=requested` |
  | `active` | conflict — already a member | 409 `ALREADY_ENROLLED` |
  | `removed` | conflict — cannot self-rejoin a removed enrollment | 409 `ENROLLMENT_REMOVED` |

- **Accept/reject idempotent replay** (existing row for `:id`, owned by caller):

  | Current status | `accept` | `reject` |
  |---|---|---|
  | `requested` | → `active` + **publish event** → 200 | → `rejected` → 200 |
  | `active` | idempotent → 200, **no event** | conflict → 409 `ENROLLMENT_NOT_PENDING` |
  | `rejected` | conflict → 409 `ENROLLMENT_NOT_PENDING` | idempotent → 200 |
  | `left` / `removed` | conflict → 409 `ENROLLMENT_NOT_PENDING` | conflict → 409 `ENROLLMENT_NOT_PENDING` |

- **Exactly-one event on accept.** The `requested → active` transition and `pgmq.send('enrollment_events', payload)` happen in **one transaction** inside `teacher_respond_to_enrollment`. The enrollment row is taken `FOR UPDATE`, serializing concurrent accepts; the second caller observes `active` and returns the idempotent 200 path without enqueuing. The payload is exactly `@bujhchi/types`'s `EnrollmentActivatedEvent`: `{ enrollment_id, student_id, batch_id, activated_at }`, where `activated_at` is the `last_activated_at = now()` written by the same transition. A legitimate re-activation (student was `rejected`, re-applied, accepted again) **does** publish a fresh event — Block 18 owns downstream idempotency.

**Wrong-code handling, rate limiting, and audit (join):**
- **Rate limit: 5 join attempts per IP per minute** (bucket `enrollments:join`, per-IP, `60_000` ms window — reuses `checkRateLimit`). Exceed → `429 RATE_LIMIT_EXCEEDED` + `Retry-After`. This 429 happens **before** the RPC; throttled attempts are not audited.
- **Well-formed-but-nonexistent / archived code** → the RPC reports `invalid_code`; the API returns `404 JOIN_CODE_INVALID` ("That join code did not match an active batch."). Archived batches and nonexistent codes return the **same** response (existence-hiding — never reveal whether a code is real-but-archived vs never-existed).
- **Audit, atomically, no secrets.** On an `invalid_code` outcome the RPC writes one `public.admin_audit_logs` row **in the same transaction** (guaranteed even if the API process dies after the call): `admin_user_id = NULL`, `action_type = 'enrollment_join_invalid_code'`, `target_entity_type = 'enrollment_join'`, `metadata = { student_id, attempted_code_sha256, request_id }`. The **raw `join_code` is never stored** — only its SHA-256 (a code is a shared credential; hashing lets us correlate guessing bursts without persisting the secret). No tokens, passwords, or JWTs are written. (Audit insert is done by the `SECURITY DEFINER` RPC because `admin_audit_logs` has no `authenticated` INSERT grant — `013_rls_payments_notify_admin.sql:157` grants `select` only.)

**Done when (acceptance):**
1. A student with a valid `join_code` for an active batch `POST /api/v1/enrollments/join` → **200** `{ enrollment_id, batch_name, teacher_name, status: "requested" }`; exactly one `enrollments` row exists for `(student, batch)` with `status='requested'`, `requested_at` set.
2. **Idempotent join:** the same student re-posts the same code → **200**, same `enrollment_id`, still exactly one row (no duplicate; UNIQUE upheld).
3. **Reapply:** a `rejected` (or `left`) row → join flips it to `requested` (200); a `removed` row → **409 `ENROLLMENT_REMOVED`**; an `active` row → **409 `ALREADY_ENROLLED`**.
4. **Wrong code:** a well-formed code matching no active batch → **404 `JOIN_CODE_INVALID`**, and exactly one `admin_audit_logs` row (`enrollment_join_invalid_code`) exists with **no raw code** in `metadata` (only `attempted_code_sha256`). An archived batch's code → same 404 (no existence leak). A malformed code → **400 `VALIDATION_FAILED`** with **no** audit row.
5. **Join auth:** unauthenticated → **401**; teacher or admin caller → **403** (`requireBearerStudentSession` rejects non-students); only a student may join.
6. **Join rate limit:** the 6th join attempt from one IP within a minute → **429** with `Retry-After`.
7. The owning teacher `POST /api/v1/enrollments/:id/accept` on a `requested` enrollment → **200** `{ enrollment_id, status: "active", student_name }`; the row is `active` with `joined_at`/`responded_at`/`last_activated_at` set; and **exactly one** message is present on the `enrollment_events` queue whose JSON equals `{ enrollment_id, student_id, batch_id, activated_at }`.
8. **Reject:** owning teacher `:id/reject` on a `requested` enrollment → **200** `{ status: "rejected", student_name }`; `rejected_at`/`responded_at` set; **no** `enrollment_events` message produced.
9. **Accept/reject idempotency & illegal transitions:** a second `accept` on an already-`active` row → **200**, **no second** queue message; `accept` on a `rejected` row or `reject` on an `active` row → **409 `ENROLLMENT_NOT_PENDING`**.
10. **Accept/reject auth & ownership:** unauth → **401**; student caller → **403**; a teacher who does not own the batch, or whose plan is inactive, or an unknown `:id` → **404 `ENROLLMENT_NOT_FOUND`** for ownership/existence failures and **403 `FORBIDDEN`** for inactive-plan (existence-hiding: never confirm another teacher's enrollment exists).
11. Local validation commands (§7) pass: new `apps/web/tests/enrollments.test.ts`, full web suite, `pnpm rls:10` regression (Block 10 + `teacher_set_enrollment_status` unchanged), `pnpm typecheck`, `pnpm check:docs`.

---

## 2. Error table (Failure Taxonomy)

Every 4xx/5xx uses the standard envelope `{ error: { code, message, request_id, details? } }`. `code` is SCREAMING_SNAKE from `apps/web/src/lib/api/errors.ts`.

| HTTP | code | When | caller_fault | retryable | Notes / do_not_leak |
|---|---|---|---|---|---|
| 400 | `VALIDATION_FAILED` | Join body fails Zod (missing/empty/malformed `join_code` — wrong length or ambiguous chars), or `:id` is not a UUID. | yes | no (until input fixed) | `details[]` lists field errors. Malformed codes **never** reach the RPC and are **not** audited. Never echo raw DB errors. |
| 401 | `UNAUTHORIZED` | No/empty Bearer token, or token resolves to no app role. | yes | yes (after re-auth) | Do not leak token contents or whether an email/account exists. |
| 403 | `FORBIDDEN` | **Join:** authenticated non-student (teacher/admin). **Accept/reject:** non-teacher, teacher with no `teachers` profile, or owning teacher **without an active plan** (RPC raises `42501` "teacher plan is not active"). | yes | no (until correct role / plan active) | Join message: "Only students can join a batch with a code." Accept/reject message: "Only teachers with an active plan can manage enrollments." |
| 404 | `JOIN_CODE_INVALID` | Join: well-formed code matches no **active** batch (nonexistent or archived — indistinguishable). | yes | no (until a valid code is used) | Audited as `enrollment_join_invalid_code` (hash only). Never reveal real-but-archived vs nonexistent. |
| 404 | `ENROLLMENT_NOT_FOUND` | Accept/reject: `:id` does not exist, is not on a batch the caller owns, or the batch is not `active`. Mapped from RPC `42501` "teacher is not authorized for this enrollment". | yes | no | Ownership/existence failures are deliberately 404, not 403, to avoid leaking another teacher's enrollment. |
| 409 | `ALREADY_ENROLLED` | Join: caller already has an `active` enrollment in this batch. | no | no | Not an error to retry; the student is already a member. |
| 409 | `ENROLLMENT_REMOVED` | Join: caller's existing enrollment is `removed`; self-rejoin after teacher removal is not allowed. | yes | no | Teacher must re-add. Do not reveal `with_access_revoked` state. |
| 409 | `ENROLLMENT_NOT_PENDING` | Accept/reject: enrollment is in a state from which the requested action is not a legal, non-idempotent transition (e.g., `accept` a `rejected`/`left`/`removed`, or `reject` an `active`/`left`/`removed`). Mapped from RPC `22023`. | yes | no | The same-target idempotent cases (`accept` an `active`, `reject` a `rejected`) return **200**, not 409. |
| 429 | `RATE_LIMIT_EXCEEDED` | Per-IP limit exceeded (join 5/min; accept/reject 60/min). | yes | yes (after `Retry-After`) | Standard envelope + `Retry-After`, `X-RateLimit-*`. Throttled join attempts are not audited. |
| 500 | `INTERNAL_ERROR` | Unexpected throw (DB down, malformed RPC result, `pgmq.send` failure, etc.). | no | yes | Generic message only — never surface stack traces, SQL, join codes, tokens, or env values. A failed `pgmq.send` rolls back the whole accept transaction (no orphan activation), so a retry re-attempts cleanly. |

Because these endpoints take **no `Idempotency-Key`**, there is no idempotency cache write; replay-safety comes entirely from the UNIQUE constraint + status guards in the RPCs (§6). No 4xx here is cached — each call re-evaluates current state.

---

## 3. Allowed paths

Composer may create/edit **only** these. Everything else — especially Block 10 migrations/policies, the `teacher_set_enrollment_status` RPC, the `batches`/`enrollments` schema, and any Block 18 backfill code — is out of scope.

```
packages/contracts/src/classrooms.ts                  # JoinBatchRequest, JoinBatchResponse, EnrollmentActionResponse, parseJoinBatchRequest (reuses JOIN_CODE_PATTERN)
packages/contracts/src/index.ts                       # re-export new classroom contracts

apps/web/src/lib/api/errors.ts                        # add JOIN_CODE_INVALID, ENROLLMENT_NOT_FOUND, ENROLLMENT_NOT_PENDING, ALREADY_ENROLLED, ENROLLMENT_REMOVED codes
apps/web/src/lib/api/require-bearer-session.ts        # add requireBearerStudentSession (student-only; resolves students.id)
apps/web/src/lib/classrooms/enrollments.ts            # handleJoinBatch / handleAcceptEnrollment / handleRejectEnrollment + mapRpcError
apps/web/src/lib/classrooms/join-batch-rpc.ts         # callStudentJoinBatchByCode wrapper
apps/web/src/lib/classrooms/respond-enrollment-rpc.ts # callTeacherRespondToEnrollment wrapper

apps/web/src/app/api/v1/enrollments/join/route.ts          # POST -> handleJoinBatch
apps/web/src/app/api/v1/enrollments/[id]/accept/route.ts   # POST -> handleAcceptEnrollment
apps/web/src/app/api/v1/enrollments/[id]/reject/route.ts   # POST -> handleRejectEnrollment

supabase/migrations/016_enrollment_join_respond_rpc.sql    # student_join_batch_by_code(), teacher_respond_to_enrollment() — FUNCTIONS ONLY

apps/web/tests/enrollments.test.ts                    # Block 17 behavioral tests (real Supabase Auth JWT clients + queue assertions)
```

Reuse without modifying: `apps/web/src/lib/api/http.ts`, `rate-limit.ts`, `supabase.ts`, the existing `requireBearerTeacherSession` in `require-bearer-session.ts`, the auth/role helper, and all Block 10 helpers/policies + `teacher_set_enrollment_status`. The `idempotency.ts` helpers are **not** used by this block (no `Idempotency-Key`). A teacher-home "pending requests / accept-reject" UI and a student-home "join a batch" UI may be wired in `apps/web/src/app/teacher/home/**`, `apps/web/src/app/student/home/**`, or `apps/web/src/components/**`, but **UI is not required for Block 17 acceptance** (the contract is the API). Docs edited **after** acceptance are listed in §8.

---

## 4. Non-goals

Do **not** build, touch, or pre-stage:

- **Late-join submission backfill** — Block 18. Accept publishes the `EnrollmentActivatedEvent` and stops. This block creates **no** `submissions`/`submission_answers` rows and does **not** consume the `enrollment_events` queue.
- **Modifying `teacher_set_enrollment_status`** — left exactly as Block 10 shipped it; the new `teacher_respond_to_enrollment` RPC is additive (Trap B).
- **Any change to `batches`/`enrollments` table structure, constraints, indexes, or Block 10 RLS policies.** Migration 016 adds functions only. The `students insert own requested enrollment for active batch` policy is unchanged.
- **Student leave / teacher remove / `with_access_revoked` toggling** — not in scope. The RPCs read these states defensively (the join matrix) but no endpoint here produces `left` or `removed`.
- **Join-code expiry, rotation, or batch create** — Block 16 (already shipped). This block does not regenerate or expire codes.
- **A second enrollment row, ever.** One row per `(student_id, batch_id)`; reactivate in place.
- **Idempotency-Key handling / `idempotency_keys` cache** for these endpoints — they are naturally idempotent (§6); do not add the header or cache.
- **Notifications / push** on accept/reject — Block 38. No `notifications` writes here.
- **Service-role key in any client/UI surface.** The user JWT client calls the RPCs (RLS/`current_*` derive identity); the service-role client is used **only** by the test harness for setup/teardown, never in request handlers for these routes. (The audit write happens **inside** the `SECURITY DEFINER` RPC, not via a service-role client in the handler.)

---

## 5. Auth / RLS assumptions

- **Bearer JWT, not cookies.** All three routes authenticate via `Authorization: Bearer <jwt>`.
  - **Join** uses a **new** `requireBearerStudentSession(request)` (added to `require-bearer-session.ts`): resolves the app role via `resolveAppRole`, requires `role === 'student'`, loads `students.id`. No token → **401**; teacher/admin or missing student profile → **403**. It returns the **student's user-JWT Supabase client** (not service-role).
  - **Accept/reject** reuse the existing `requireBearerTeacherSession` (allows `teacher`/`admin`, requires a `teachers` row). No token → 401; non-teacher / no teacher profile → 403.
- **RLS + RPCs are the authority** (Block 10, do not weaken):
  - `student_join_batch_by_code(p_join_code)` is `SECURITY DEFINER`, called on the **student's JWT client**. It re-derives `private.current_student_id()` (NULL → raise `42501` → **403**), looks up the active batch by code, and performs the upsert/reactivation. Because it is `SECURITY DEFINER`, it can read `batches.name` + `teachers.full_name` and write the enrollment + audit row that the student's own JWT could not (Trap A). It does **not** bypass identity — `current_student_id()` still gates the actor.
  - `teacher_respond_to_enrollment(p_enrollment_id, p_action)` is `SECURITY DEFINER`, called on the **teacher's JWT client**. It re-derives `private.current_teacher_id()` + `private.teacher_has_active_plan(...)`, and `SELECT ... FOR UPDATE` the enrollment joined to its batch constrained to `teacher_id = caller AND batches.status='active'`. Not-owner / not-found / inactive-batch → `42501` "teacher is not authorized for this enrollment" → **404**; inactive-plan → distinct `42501` message → **403**.
  - The **existing** Block 10 enrollment policies (no authenticated UPDATE; insert only `requested` for active batch; select for owner-teacher/self-student/admin) are preserved. All enrollment status transitions continue to flow only through `SECURITY DEFINER` RPCs — no direct client `UPDATE enrollments.status` (classrooms compass invariant).
- **Audit boundary.** `admin_audit_logs` has no `authenticated` INSERT grant; the invalid-code audit row is therefore written **inside** the `SECURITY DEFINER` join RPC (owner privilege), in the same transaction as detection, with `admin_user_id = NULL` and the acting `student_id` carried in `metadata` — matching the admin compass pattern for non-admin audited actions ("student-initiated audited action"). No raw join code, token, or password is ever written (only `attempted_code_sha256`).
- **Function hardening.** Both new functions: `SET search_path = ''`, schema-qualify everything (`public.*`, `private.*`, `pgmq.*`), `REVOKE ALL ... FROM public, anon`, `GRANT EXECUTE ... TO authenticated, service_role` — mirroring the Block 10/14 RPC conventions.

---

## 6. Idempotency / replay decision

**None of the three endpoints take an `Idempotency-Key`.** Per API conventions (`design/99999-build-order.md:76`), accept/reject are naturally idempotent because the resource id makes the action idempotent; join is naturally idempotent because of `enrollments_student_batch_unique`. Replay-safety is structural, not cache-based:

| Route | Idempotency mechanism | Event safety |
|---|---|---|
| `POST /enrollments/join` | `UNIQUE(student_id, batch_id)` + status matrix in the RPC: a second identical join finds the existing `requested` row and returns it unchanged. | n/a (join emits no event). |
| `POST /enrollments/:id/accept` | `SELECT ... FOR UPDATE` on the enrollment + transition guard: only `requested → active` enqueues. Replay observes `active` and returns 200 without enqueuing. | **Exactly one** `EnrollmentActivatedEvent` per genuine activation; the row lock serializes concurrent accepts. |
| `POST /enrollments/:id/reject` | Same lock + guard: only `requested → rejected` mutates; replay observes `rejected`, returns 200. | n/a (reject emits no event). |

- **Atomic enqueue is the recovery strategy.** `pgmq.send` runs inside the accept RPC's transaction. If it throws, the whole transaction rolls back (status stays `requested`, no message) and the client may retry safely — there is no "activated but un-enqueued" window and no separate outbox/recovery job is needed. This is strictly stronger than an app-side enqueue-after-commit and is the reason accept lives in a DB RPC rather than in the route handler.
- **Re-activation legitimately re-emits.** If a `rejected` student re-applies (join → `requested`) and is accepted again, a **new** `EnrollmentActivatedEvent` is published (new `last_activated_at`). Block 18's consumer must be idempotent per `(enrollment_id, activated_at)` (or per delivery+student); that is Block 18's contract, recorded here as a downstream assumption.
- **Join replay across statuses** is fully specified by the §1 join matrix; there is no hidden "create vs replay" branch in the response (always 200, always the same body shape).

---

## 7. Validation commands (PowerShell, from `D:\bujhchi`)

Local Supabase must be running (`pnpm db:start`, Docker up). Apply migration `016` with a reset.

```powershell
pnpm exec supabase db reset --workdir .   # re-applies all migrations incl. 016
pnpm db:types                              # regen generated types (both new RPC signatures)

# Block 17 API tests (real Supabase Auth JWT clients + enrollment_events queue assertions) — primary gate
$status = pnpm exec supabase status -o json | ConvertFrom-Json
$env:SUPABASE_SERVICE_ROLE_KEY = $status.SERVICE_ROLE_KEY
$env:SUPABASE_ANON_KEY = $status.ANON_KEY
$env:NEXT_PUBLIC_SUPABASE_URL = $status.API_URL
$env:NEXT_PUBLIC_SUPABASE_ANON_KEY = $status.ANON_KEY
pnpm --filter apps-web test                # includes apps/web/tests/enrollments.test.ts (+ batches.test.ts regression)

# Regression + repo-wide gates
pnpm rls:10                                # Block 10 classroom RLS + teacher_set_enrollment_status unchanged (regression guard)
pnpm typecheck
pnpm --filter @bujhchi/db typecheck
pnpm check:docs                            # doc-drift checker — must stay green after §8 edits
git diff --check
```

Queue assertion guidance for `enrollments.test.ts`: after an accept, read the event with the service-role client via `pop_queue_once('enrollment_events')` (or `read_queue_once`) and assert the message JSON equals `{ enrollment_id, student_id, batch_id, activated_at }`; after a reject, assert the queue yields no message for that enrollment. Tests must clean up created Auth users, enrollments, batches, plan periods, audit rows, and drained queue messages in `afterEach` (mirror `batches.test.ts`).

RLS note: this block adds **no** RLS policies, so `pnpm rls:10` runs only as a regression guard that migration 016 did not disturb Block 10 policies **or** the `teacher_set_enrollment_status` RPC. Cross-actor isolation for the new endpoints (student cannot accept; non-owner teacher gets 404; teacher/admin cannot join) is asserted by `enrollments.test.ts` with real JWTs. If migration 016 is found to require any policy or `teacher_set_enrollment_status` change, that is out of scope — escalate to Monir.

---

## 8. Docs / registry updates after acceptance

- `docs/ai/block-status.md` — flip Block 17 to 🏁 with key output (`POST /api/v1/enrollments/join`, `:id/accept`, `:id/reject`, migration `016`); add `016_enrollment_join_respond_rpc.sql` to the migrations table (functions-only row) and to the Functions/triggers list (note: writes `admin_audit_logs`, sends to `enrollment_events`); move "Current position" to Block 18.
- `AGENTS.md` — update current-state to record Block 17 complete and set Next = Block 18; add a Block 17 validation line.
- `docs/ai/compass/classrooms.md` — bump `last_verified` to `@ block-17`; under `public_surface` add the three endpoints, `public.student_join_batch_by_code()`, and `public.teacher_respond_to_enrollment()`; record (non_obvious_patterns) the join status matrix incl. **rejected/left → requested reapply, removed/active → conflict**, the **exactly-once atomic enqueue**, and the **hash-only wrong-code audit**; note that `teacher_set_enrollment_status` remains the Block 10 primitive and is superseded for the API by the new respond RPC.
- `docs/ai/compass/admin.md` — bump `last_verified` to `@ block-17`; under non_obvious_patterns add `enrollment_join_invalid_code` as a student-initiated audited action (`admin_user_id = NULL`, hash-only metadata, no secrets).
- `docs/ai/consumer-registry.yaml` — register new stable surfaces: `api:POST /api/v1/enrollments/join`, `api:POST /api/v1/enrollments/:id/accept`, `api:POST /api/v1/enrollments/:id/reject`, `db:student_join_batch_by_code`, `db:teacher_respond_to_enrollment`, `contracts:parseJoinBatchRequest`; update `@bujhchi/types:EnrollmentActivatedEvent` and `pgmq:enrollment_events` to mark Block 17 as the live publisher (was "publishes"); add Block 18 as consumer. Bump the header "Last updated" to `@ block-17`.
- `design/99999-build-order.md` — confirm the Block 17 done-when language about "rejected stays rejected" is interpreted per Trap C (teacher cannot resurrect; student may reapply). If any wording needs tightening to match, that edit overrides source-of-truth and **requires Monir's sign-off**.
- `apps/web/README.md`, `packages/db/README.md` if their documented surfaces changed.
- Run `pnpm check:docs` green.

Do **not** commit unless Monir explicitly asks.

---

## 9. RPCs (behavioral summaries)

### `public.student_join_batch_by_code(p_join_code text)` — returns one row `(outcome text, enrollment_id uuid, batch_name text, teacher_name text, status text)`

1. `v_student_id := private.current_student_id()`; NULL → `raise exception ... using errcode='42501'` ("student is not authorized") → **403**.
2. `SELECT id, teacher_id, name INTO v_batch FROM public.batches WHERE join_code = p_join_code AND status='active'`. **Not found** → insert one `public.admin_audit_logs` row (`action_type='enrollment_join_invalid_code'`, `admin_user_id=NULL`, `target_entity_type='enrollment_join'`, `metadata = jsonb_build_object('student_id', v_student_id, 'attempted_code_sha256', encode(digest(p_join_code,'sha256'),'hex'), 'request_id', <optional>)`) and **return** `outcome='invalid_code'` (do **not** raise — raising would roll back the audit row). API maps to **404 `JOIN_CODE_INVALID`**.
3. Resolve `teacher_name` from `public.teachers.full_name` for `v_batch.teacher_id`.
4. `SELECT ... FOR UPDATE` the existing enrollment for `(v_student_id, v_batch.id)`:
   - **none** → `INSERT` `status='requested'`, `requested_at=now()`; `outcome='joined'`.
   - `requested` → no change; `outcome='already_requested'`.
   - `rejected` → `UPDATE` to `status='requested'`, `requested_at=now()`, `rejected_at=NULL`, `responded_at=NULL`; `outcome='reapplied'`.
   - `left` → `UPDATE` to `status='requested'`, `requested_at=now()`, `left_at=NULL`; `outcome='reapplied'`.
   - `active` → `outcome='already_active'` (API → **409 `ALREADY_ENROLLED`**).
   - `removed` → `outcome='removed'` (API → **409 `ENROLLMENT_REMOVED`**).
5. Return `(outcome, enrollment_id, batch_name, teacher_name, status)`. For the four success outcomes (`joined`/`already_requested`/`reapplied`) the API returns **200** with `status='requested'`.

> Note: when re-applying `rejected`/`left` → `requested`, only set the columns the `enrollments` CHECK constraints require for `requested` (clear the prior terminal-state columns); leave `joined_at`/`last_activated_at` untouched (a prior `joined_at` legitimately records the first activation and is immutable).

### `public.teacher_respond_to_enrollment(p_enrollment_id uuid, p_action text)` — returns one row `(enrollment_id uuid, status text, student_name text)`

1. `v_teacher_id := private.current_teacher_id()`; NULL → `42501` "teacher is not authorized" → **403** (handled as forbidden by the helper before this in practice; RPC still guards).
2. `if not private.teacher_has_active_plan(v_teacher_id)` → `42501` "teacher plan is not active" → **403**.
3. `if p_action not in ('accept','reject')` → `22023` (defensive; the API only ever passes the route-derived action).
4. `SELECT e.* ... FROM public.enrollments e JOIN public.batches b ON b.id=e.batch_id WHERE e.id=p_enrollment_id AND b.teacher_id=v_teacher_id AND b.status='active' FOR UPDATE OF e`; **not found** → `42501` "teacher is not authorized for this enrollment" → **404 `ENROLLMENT_NOT_FOUND`**.
5. Resolve `student_name` from `public.students.full_name` for `e.student_id`.
6. Transition by current status:
   - `accept`: `requested` → set `status='active'`, `responded_at=now()`, `joined_at=coalesce(joined_at, now())`, `last_activated_at=now()`, `rejected_at=NULL`; then `pgmq.send('enrollment_events', to_jsonb(EnrollmentActivatedEvent))` **in this transaction** with `{enrollment_id, student_id, batch_id, activated_at := last_activated_at}`. `active` → **idempotent**: no update, **no send**. else (`rejected`/`left`/`removed`) → `22023` → **409 `ENROLLMENT_NOT_PENDING`**.
   - `reject`: `requested` → set `status='rejected'`, `responded_at=now()`, `rejected_at=now()`. `rejected` → **idempotent**: no update. else → `22023` → **409 `ENROLLMENT_NOT_PENDING`**.
7. Return `(p_enrollment_id, <new or current status>, student_name)` → API **200**.

> The event payload must be built to **exactly** match `@bujhchi/types`'s `EnrollmentActivatedEvent` key set (`enrollment_id, student_id, batch_id, activated_at`) and nothing else — Block 18 deserializes it.

---

## 10. Implementer / reviewer notes

- **Two RPCs, one transaction each.** Keep both functions `plpgsql`, `SECURITY DEFINER`, `SET search_path = ''`, fully schema-qualified. `pgmq.send` and the `digest()` call (pgcrypto, already enabled in migration `015`) must be schema-qualified (`pgmq.send`, `public.digest`/`extensions.digest` — verify the `digest` schema in this project and qualify accordingly).
- **Existence-hiding everywhere.** Map all teacher ownership/not-found/inactive-batch failures to **404**, and all join code misses (nonexistent *or* archived) to the **same 404** — never a 403-with-detail that confirms another teacher's batch or enrollment exists.
- **No raw secrets in audit.** The wrong-code audit stores only `attempted_code_sha256`; never the raw `join_code`. Never write tokens, passwords, JWTs, or provider bodies. `admin_user_id` is `NULL`; the actor is the `student_id` in `metadata`.
- **No raw error leakage.** The route handlers' top-level `try/catch` returns generic `INTERNAL_ERROR`; `mapRpcError` matches on the RPC's `raise` message substrings — keep those in lockstep with the SQL strings ("teacher plan is not active" → 403; "not authorized for this enrollment" → 404; "only requested" / `22023` → 409). The join RPC reports outcomes via the `outcome` column (no message-matching needed for the happy/known paths).
- **Reuse vs new RPC (answer to constraint §5):** **new RPC** `teacher_respond_to_enrollment`, `teacher_set_enrollment_status` untouched — see Trap B. The new RPC does **not** call the old one (old one raises on the idempotent-replay states we must return 200 for).
- **No `Idempotency-Key`** on any of the three routes; do not import `idempotency.ts` here. Replay-safety is the UNIQUE constraint + `FOR UPDATE` + status guards.
- **Kimi review focus (Safety pass):**
  1. Can a teacher/admin/anon ever `join`, or a student ever `accept`/`reject`? (role gating at handler **and** RPC.)
  2. Can a non-owner or inactive-plan teacher accept/reject, and is the failure a 404 (not a leak)?
  3. Does a replayed/concurrent `accept` ever publish a **second** `EnrollmentActivatedEvent`? (FOR UPDATE + status guard + transactional `pgmq.send`.)
  4. Does `reject` ever publish an event? (it must not.)
  5. Is the raw `join_code` ever persisted (audit metadata, logs, error bodies)? It must only ever appear as a SHA-256.
  6. Does a malformed code get audited or rate-limited as a "wrong attempt"? (No — 400 before the RPC.) Does a well-formed miss get audited exactly once with no existence leak vs archived?
  7. Is one row per `(student, batch)` preserved across join → reject → reapply → accept (no duplicate insert, `joined_at` immutability honored)?
  8. Is the service-role client kept out of the request handlers for these routes (audit is written inside the definer RPC)?
