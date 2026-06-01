# Block 18 — Enrollment backfill worker — Mini-Spec

owner: Monir
mode: 🟡 Standard (Opus-planned per Blocks 14–18 handoff override)
depends_on: Block 17 (`teacher_respond_to_enrollment` publishes `EnrollmentActivatedEvent` to the `enrollment_events` PGMQ queue), Block 09 (`enrollment_events` queue + `read_queue_once` / `pop_queue_once`), Block 08 (`assignment_deliveries`, `submissions`, `submission_answers`, owner-column triggers), Block 12 (seed helpers + legacy flat `questions_snapshot`)
last_planned: 2026-06-01
status: complete
last_verified: 2026-06-01 @ block-18-acceptance

> Planning artifact for Cursor Composer 2.5. 🟡 Standard requires this mini-spec **plus the error table** (§2) and one OpenCode Kimi adversarial review pass before acceptance. See `docs/workflows/cursor-handoff-blocks-14-18.md`. This block introduces the **first real `apps/worker` runtime** and adds migration `017` (**functions only** — one backfill RPC, one delivery-lock helper, one queue-ack helper). It must **not** modify the Block 17 event publish path, the `enrollment_events` queue definition, or any Block 08–13 table/policy. Service-role only; no client JWT writes.

---

## 0. Planning traps resolved (READ FIRST)

Five conflicts surfaced between the requested feature, the shipped schema, and the Block 09 queue helpers. Each is resolved here before implementation.

### Trap A — Build-order says `status = 'open'`; the schema has no `open` delivery status

`design/99999-build-order.md:748` says backfill targets deliveries where `deadline > now()` and `status = 'open'`. The shipped `assignment_deliveries_status_check` (`003_assignments.sql:103`) allows only `draft, published, closed, held, processing, completed, failed` — **there is no `open`**. The partial hot-path index `idx_assignment_deliveries_status_deadline_open` (`003_assignments.sql:139`) is defined `WHERE status = 'published'`, and `12-rls-design.md:1019` says backfill targets "still-open **published** deliveries whose deadline has not passed."

**Decision: "open for late join" = `status = 'published'` AND `deadline > now()`.** The literal `'open'` in the build-order is interpreted as `'published'`. All other statuses are explicitly excluded: `draft` (not released), `closed`/`completed`/`failed` (per `12-rls-design.md:1019` — *"Do not backfill closed or completed deliveries"*), and `held`/`processing` (mid-grading; a late joiner must not be injected into a run already counting `pending_count`). The qualifying-delivery query and the post-lock re-check both use exactly this predicate.

### Trap B — `questions_snapshot` carries no `assignment_question_id`, but `submission_answers.assignment_question_id` is a NOT NULL FK

The student-safe snapshot (legacy flat array from `seedDelivery`, `helpers.ts:411`, and the Block 22 `QuestionsSnapshot`) holds only `{display_order, question_number, max_marks(, question_text)}` — **never** the `assignment_questions.id`. `submission_answers` (`004_submissions.sql:63`) requires `assignment_question_id` (FK) and `max_marks` (NOT NULL, must be **positive**), and the `a_enforce_submission_answer_owner_columns` trigger (`012_rls_submissions_processing.sql:240`) **rejects** any row whose `max_marks` ≠ the parent `assignment_questions.max_marks` or whose question does not belong to the delivered assignment.

**Decision: resolve `(assignment_question_id, max_marks)` from `public.assignment_questions`, using the snapshot only as the authoritative *list of which* questions.** For the delivery's `assignment_id`, select `assignment_questions` where `is_selected = true` and `question_number` ∈ the snapshot's `question_number` set; insert one `submission_answers` row per matched question, taking `id` and `max_marks` **from `assignment_questions`** (so the owner-column trigger is satisfied by construction). If any snapshot `question_number` fails to resolve to a selected `assignment_questions` row, raise an integrity error (retryable; see §2 `BACKFILL_SNAPSHOT_MISMATCH`) rather than silently dropping a question. Block 11 freezes both `assignment_questions` content and `questions_snapshot` after delivery, so this match is stable.

### Trap C — The delivery advisory-lock helper does not exist yet

`12-rls-design.md:1028-1053` mandates that *every* workflow mutating delivery participation take a transaction-scoped advisory lock per delivery, via one shared helper `private.lock_assignment_delivery(delivery_id uuid)`, acquired in ascending `assignment_delivery_id` order, with a **re-read of status/deadline after acquiring the lock**. Grep confirms no migration defines it yet — Block 18 is the first workflow that needs it.

**Decision: define `private.lock_assignment_delivery(uuid)` in migration `017`** using the two-`int4` advisory form from the design (`pg_advisory_xact_lock(170742113, hashtext(delivery_id::text))`). This is the shared helper Blocks 22/26 will reuse; it is created once here. The backfill RPC locks each qualifying delivery before re-checking `status='published' AND deadline>now()` and inserting rows.

### Trap D — Block 09 exposes `read_queue_once` and `pop_queue_once` but **no targeted delete (ack) helper**

`008_queue.sql` exposes `read_queue_once(queue, vt)` (reads + sets a visibility timeout, message reappears after `vt` if not deleted) and `pop_queue_once(queue)` (atomic read **and delete**). Targeted `pgmq.delete(queue, msg_id)` is **not** wrapped, and `authenticated`/`service_role` clients cannot call `pgmq.*` directly through PostgREST. `pop_queue_once` deletes on read, so a crash *after* pop but *before* the backfill commits would **lose the event** (at-most-once) — unacceptable for "the student must get their slots."

**Decision: use the read-with-visibility-timeout + explicit-ack pattern, and add one thin ack wrapper `public.delete_queue_message(p_queue_name text, p_msg_id bigint)` (SECURITY DEFINER over `pgmq.delete`) in migration `017`.** Flow per message: `read_queue_once('enrollment_events', vt)` → idempotent backfill RPC (its own committed transaction) → `delete_queue_message('enrollment_events', msg_id)`. If the worker dies between commit and ack, the message reappears after `vt` and reprocessing is a no-op (Trap E). `pop_queue_once` is **not** used in the live path precisely because it cannot give at-least-once; it remains available to tests for draining. This keeps migration `017` functions-only and does not touch the Block 09 queue definition.

### Trap E — A late joiner who is re-activated (rejected → reapply → accept) re-emits the event

Block 17 deliberately publishes a **fresh** `EnrollmentActivatedEvent` on every genuine `requested → active` transition, including re-activations (block-17 mini-spec §6). Block 18 therefore receives duplicate-by-(enrollment) events legitimately, plus at-least-once redeliveries from Trap D.

**Decision: idempotency is structural, via the existing UNIQUE constraints + `ON CONFLICT DO NOTHING`.** `submissions_student_delivery_unique` (`004_submissions.sql:20`) and `submission_answers_submission_question_unique` (`004_submissions.sql:77`) make a second backfill of the same (student, delivery) a no-op. The worker writes nothing to a "processed events" ledger — the destination rows *are* the idempotency key. See §7.

**Migration added by this block:** `supabase/migrations/017_enrollment_backfill_rpc.sql` — adds `public.backfill_enrollment_submissions(uuid)`, `private.lock_assignment_delivery(uuid)`, and `public.delete_queue_message(text, bigint)` (**functions only**). **No** change to any table, constraint, trigger, policy, the `enrollment_events` queue, or the Block 17 RPCs.

---

## 1. Mini-spec

**What:** A run-once worker in `apps/worker` that consumes `EnrollmentActivatedEvent` messages from the `enrollment_events` PGMQ queue and backfills submission slots so a freshly-accepted student can participate in deliveries that were already published before they joined.

For each message: load the enrollment, and for **each `assignment_delivery` in that enrollment's batch where `status = 'published'` and `deadline > now()`**, create — in one transaction, under a per-delivery advisory lock — **one `submissions` row** (`status='not_started'`) for the student and **one `submission_answers` row per question in `questions_snapshot`** (`status='not_started'`, `max_marks` from `assignment_questions`). If no qualifying deliveries exist, it is a clean **no-op** (no rows, no error). The worker is invokable as a one-shot CLI / from vitest — **no long-running daemon**.

**Input:** one queue message whose `message` JSON is exactly `@bujhchi/types`'s `EnrollmentActivatedEvent`:
```ts
interface EnrollmentActivatedEvent {
  enrollment_id: string;   // authoritative — all other fields are re-derived from this row
  student_id: string;
  batch_id: string;
  activated_at: string;    // ISO; carried through for observability only
}
```
The handler treats `enrollment_id` as the single source of truth and **re-derives** `student_id`/`batch_id` from the `enrollments` row inside the RPC (guards against a stale/forged payload). `student_id`/`batch_id` from the event are used only to validate the payload shape and for log correlation.

**Output:** zero or more `submissions` + `submission_answers` rows, plus an ack (queue delete) for each successfully processed message. The handler returns a structured result:
```ts
interface BackfillResult {
  enrollment_id: string;
  deliveries_considered: number;   // published & deadline>now() in the batch at lock time
  submissions_created: number;     // newly inserted (ON CONFLICT skips counted separately)
  submissions_existing: number;    // already present (idempotent replay)
  answers_created: number;
}
interface RunOnceSummary {
  messages_read: number;
  messages_acked: number;
  messages_failed: number;         // left for redelivery (vt) — not acked
  messages_dead_lettered: number;  // poison messages deleted after read_ct threshold
}
```
The CLI prints `RunOnceSummary` as JSON and exits `0` when `messages_failed === 0`, non-zero otherwise (§2).

**Decisions baked into the contract:**
- **`enrollment_id` is authoritative.** The backfill RPC re-reads the enrollment; if it is not `active` (e.g., the student was removed between publish and processing), the message is **acked as a no-op** — we do not create slots for a non-member. This is defensive, not an error.
- **Only `published` + `deadline > now()` deliveries** are backfilled (Trap A). The set is computed, then each delivery is locked in ascending `id` order and the predicate **re-checked under the lock** (Trap C) — a delivery that closed while we waited for the lock is skipped.
- **`submissions.status = 'not_started'`, `submission_answers.status = 'not_started'`.** A late joiner has done no work yet. This differs from `seedSubmission` (which fakes `submitted`/`uploaded`); backfill creates *empty* slots, matching Block 22's at-publish behavior.
- **`max_marks` and `assignment_question_id` come from `assignment_questions`, not the snapshot** (Trap B). The snapshot's `question_number` list selects *which* questions; the canonical values come from the frozen `assignment_questions` rows so the owner-column trigger passes.
- **Both snapshot shapes are supported** (§9): a top-level JSON **array** (Block 12 / `seedDelivery`) and the Block 22 **object** `{schema_version, questions:[...], total_max_marks}`. The RPC normalizes to "the array of question objects" before reading `question_number`s.
- **At-least-once, idempotent.** Read-with-vt + explicit ack (Trap D); UNIQUE + `ON CONFLICT DO NOTHING` (Trap E).

**Done when (acceptance):**
1. **Late-join backfill happens.** Seed a batch with one **published** delivery (deadline in the future, 1 assignment × N questions) and a student who is **not** yet enrolled. Accept the student via the Block 17 accept path (which enqueues one `EnrollmentActivatedEvent`). Run the worker once → the student now has exactly **one `submissions` row** (`status='not_started'`) for that delivery and **N `submission_answers` rows** (`status='not_started'`, each `max_marks` matching its `assignment_questions.max_marks`), and the queue message is **deleted**.
2. **No-op when nothing is open.** Same setup but the only delivery is `closed` (or `deadline <= now()`, or `draft`) → running the worker creates **zero** rows, **no error**, and the message is acked. `RunOnceSummary.submissions_created = 0`.
3. **Idempotent replay.** Run the worker again on a re-enqueued duplicate event for the same enrollment (e.g., reject → reapply → accept produced a second event) → **no duplicate** `submissions`/`submission_answers` rows (UNIQUE upheld); `submissions_created = 0`, `submissions_existing = 1`. Crash-retry is simulated by leaving a message unacked (don't call delete) and re-running → still no duplicates.
4. **Multiple open deliveries.** A batch with 2 published deliveries × differing question counts → the student gets one submission per delivery and the correct per-delivery answer counts; deliveries are locked in ascending `id` order.
5. **Mixed snapshot shapes.** One delivery seeded with the legacy flat array and one with the Block 22 `{questions:[...]}` object → both backfill correctly (§9).
6. **Removed-student guard.** If the enrollment is no longer `active` at processing time → no rows created, message acked as no-op (not an error).
7. **Mark scheme never touched.** The worker reads `assignment_deliveries.questions_snapshot` (student-safe) and `assignment_questions` (id + max_marks) only; it never reads or writes `delivery_grading_snapshot` / mark-scheme text.
8. **Service-role only.** The worker authenticates with `SUPABASE_SERVICE_ROLE_KEY`; no user JWT is constructed and no client-side write path is used. The backfill RPC is `SECURITY DEFINER`, granted to `service_role`.
9. **Run-once shape.** `pnpm --filter apps-worker backfill:once` drains the queue and exits; there is no daemon/`while(true)` in the committed path. vitest invokes the handler directly.
10. Local validation commands (§10) pass: new `apps/worker/tests/enrollment-backfill.test.ts`, `pnpm --filter apps-worker typecheck`, `pnpm typecheck`, `pnpm rls:10` + `pnpm rls:11` regression (migration 017 disturbs no policy), `pnpm check:docs`.

---

## 2. Error table (Failure Taxonomy)

This is a **worker**, not an HTTP endpoint: "status" is the per-message outcome and the process exit class. Every failure is logged with `{ request_id/correlation_id, enrollment_id, msg_id, read_ct }` and **never** the queue payload verbatim if it could contain anything sensitive (it carries only UUIDs + a timestamp, so logging the IDs is fine; mark-scheme text never enters this path).

| Outcome / code | Exit class | When | caller_fault | retryable | Queue action |
|---|---|---|---|---|---|
| `OK_BACKFILLED` | 0 | Slots created (or already existed) for ≥1 qualifying delivery. | n/a | n/a | **Delete** (ack) after commit. |
| `OK_NOOP_NO_OPEN_DELIVERIES` | 0 | Enrollment `active` but no `published` + future-deadline delivery in the batch. | n/a | n/a | **Delete** (ack). |
| `OK_NOOP_NOT_ACTIVE` | 0 | Enrollment is missing / not `active` at processing time (e.g., student removed after the event). | no | no | **Delete** (ack) — replaying won't help. |
| `BACKFILL_SNAPSHOT_MISMATCH` | non-zero | A `questions_snapshot` `question_number` resolves to no selected `assignment_questions` row, or the snapshot is structurally unreadable (neither array nor `{questions:[…]}`). Integrity bug, not transient. | no (data) | yes (after fix) | **Leave** for redelivery; after `read_ct ≥ MAX_READ_CT` (default 5) **dead-letter**: delete + emit a loud `dead_letter` log so it is not redelivered forever. |
| `MALFORMED_EVENT` | non-zero | Message JSON is missing `enrollment_id` or it is not a UUID. | no | no | After `read_ct ≥ MAX_READ_CT` **dead-letter** (delete + log); below threshold, leave (lets a transient partial-write settle, though unlikely). |
| `TRANSIENT_DB_ERROR` | non-zero | Lock wait timeout, serialization failure, connection drop, `pgmq`/RPC throw. | no | yes | **Leave** for redelivery (do **not** delete); next run re-reads after `vt`. Backfill RPC transaction already rolled back, so no partial rows. |
| `CONFIG_ERROR` | non-zero (fail fast, before reading) | Missing `SUPABASE_SERVICE_ROLE_KEY` / `NEXT_PUBLIC_SUPABASE_URL`, or RPC not found (migration 017 not applied). | yes (operator) | yes (after fix) | No message consumed. |

Notes:
- **No partial backfill.** All inserts for one event happen in the single backfill RPC transaction; any throw rolls the whole thing back. There is never a "1 of N answers inserted" state to reconcile.
- **Poison-message safety.** `BACKFILL_SNAPSHOT_MISMATCH` / `MALFORMED_EVENT` must not loop forever; the `read_ct` returned by `read_queue_once` is the dead-letter trigger. (V1 has no dedicated dead-letter queue — dead-lettering = delete + structured error log for ops follow-up.)
- The run-once CLI exits non-zero if **any** message ended `messages_failed > 0` (left for redelivery), so a supervising cron/CI notices.

---

## 3. Allowed paths

Composer may create/edit **only** these. Everything else — especially Block 17's RPCs/routes, the `enrollment_events` queue definition, `@bujhchi/types/events.ts`, and any Block 08–13 table/policy — is out of scope.

```
apps/worker/package.json                                   # add deps + scripts (typecheck, test, backfill:once)
apps/worker/tsconfig.json                                  # extends ../../tsconfig.base.json, types ["node"]
apps/worker/vitest.config.ts                               # node environment
apps/worker/src/lib/supabase.ts                            # service-role client factory from env (no JWT)
apps/worker/src/lib/queue.ts                               # readOnce / ack(delete) / drain helpers over the 008/017 RPCs
apps/worker/src/enrollment-backfill/handler.ts             # processMessage(event) -> BackfillResult (pure-ish; calls the RPC)
apps/worker/src/enrollment-backfill/run-once.ts            # CLI entry: drain enrollment_events, print RunOnceSummary, exit code
apps/worker/src/enrollment-backfill/types.ts               # BackfillResult, RunOnceSummary, MAX_READ_CT, VT
apps/worker/tests/enrollment-backfill.test.ts             # Block 18 behavioral tests (real Supabase, service-role, seed helpers)

supabase/migrations/017_enrollment_backfill_rpc.sql        # backfill_enrollment_submissions(), lock_assignment_delivery(), delete_queue_message() — FUNCTIONS ONLY
```

Reuse without modifying: `packages/db/seeds/helpers.ts` (`seedTeacher`/`seedStudent`/`seedBatch`/`seedAssignment`/`seedDelivery` for test setup), `008_queue.sql` (`read_queue_once`, `pop_queue_once`), the Block 17 accept path (to *produce* a real event in tests, not to modify it), `@bujhchi/types` (`EnrollmentActivatedEvent`). `apps/worker/README.md` already documents the worker's charter — extend it only if the surface changes (optional). Docs edited **after** acceptance are listed in §11.

---

## 4. Non-goals

Do **not** build, touch, or pre-stage:

- **Assignment publishing / delivery creation** — Block 19–22. This block assumes deliveries + `questions_snapshot` already exist (seeded in tests); it never inserts/updates `assignment_deliveries` or `assignment_questions`.
- **Delivery closing / deadline auto-submit** — Block 26. The worker only *reads* delivery status/deadline; it never sets `closed`/`closed_at` or enqueues `delivery_events`.
- **Grading / processing** — Blocks 27–28. No `worker_jobs`, `batch_processing_runs`, `grading_jobs`, credit spend, or `enqueue_grading_job` calls here. Backfilled submissions are `not_started`; nothing schedules grading.
- **Notifications / push** — Block 38. No `notifications` / `notification_events` writes.
- **Mark scheme exposure.** Never read or surface `delivery_grading_snapshot` / `assignment_questions.rubric_notes` toward any student-visible row. Backfill writes only student-safe slot rows.
- **Modifying Block 17.** `teacher_respond_to_enrollment` / `student_join_batch_by_code` / the event publish shape / the `enrollment_events` queue are frozen. **If altering enrollment activation or the publish path is tempting, stop — backfill is a pure queue consumer.**
- **A long-running daemon, `pg_cron` schedule, or `while(true)` loop in the committed path.** Run-once CLI + vitest only. (A future block can wrap `run-once` in a scheduler; not now.)
- **A dedicated dead-letter queue / `worker_jobs` ledger row** for these events. Idempotency is structural (UNIQUE constraints); dead-lettering is delete-plus-log.
- **Any new table, column, constraint, trigger, or RLS policy.** Migration 017 is functions-only.
- **Service-role key in any client/UI surface.** The worker is a server-side process; the key lives only in its env. No browser/mobile code touches this.

---

## 5. Worker runtime shape (`apps/worker`)

`apps/worker` is currently a stub (`package.json` with echo scripts, a README). Block 18 stands up the minimal real runtime — mirroring the repo's existing TS conventions (`tsconfig.base.json`, ESM, `tsx` for execution, `vitest` for tests).

**`package.json`** — add `type: "module"` (already present), real scripts and deps:
```jsonc
{
  "scripts": {
    "typecheck": "tsc --noEmit",
    "test": "vitest run",
    "backfill:once": "tsx src/enrollment-backfill/run-once.ts"
  },
  "dependencies": {
    "@bujhchi/types": "workspace:*",
    "@supabase/supabase-js": "^2.106.2"
  },
  "devDependencies": {
    "@bujhchi/db": "workspace:*",     // seed helpers for tests only
    "@types/node": "^22.19.19",
    "tsx": "^4",                       // match the version pnpm already resolves at root
    "typescript": "^5.9.3",
    "vitest": "^3.2.4"
  }
}
```

**`tsconfig.json`** — mirror `packages/db/tsconfig.json`:
```jsonc
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": { "noEmit": true, "types": ["node"] },
  "include": ["src/**/*.ts", "tests/**/*.ts", "vitest.config.ts"]
}
```

**`vitest.config.ts`** — `test.environment = "node"`, no globals required (import from `vitest`), single-thread/sequential if queue ordering matters in a test.

**Module layout:**
- `src/lib/supabase.ts` — `createServiceClient()` reads `NEXT_PUBLIC_SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY`, throws `CONFIG_ERROR` early if missing. `auth: { persistSession: false, autoRefreshToken: false }`. **Service-role only.**
- `src/lib/queue.ts` — thin wrappers: `readOnce(queue, vt)` → `rpc('read_queue_once', { p_queue_name, p_vt })`; `ack(queue, msgId)` → `rpc('delete_queue_message', { p_queue_name, p_msg_id })`; (test-only) `drain`/`pop` via `pop_queue_once`.
- `src/enrollment-backfill/handler.ts` — `processMessage(client, msg): Promise<BackfillResult | { outcome, retryable }>`: validates payload (`MALFORMED_EVENT`), calls `rpc('backfill_enrollment_submissions', { p_enrollment_id })`, maps RPC errors to the §2 taxonomy. **No queue I/O here** — pure given a message, so vitest can call it directly with a hand-built event.
- `src/enrollment-backfill/run-once.ts` — the orchestrator: loop `readOnce` until the queue returns no message (or a max-iteration safety cap, e.g. 1000); for each, `processMessage`; on a terminal-success/no-op outcome `ack`; on `TRANSIENT_DB_ERROR` leave; on poison + `read_ct ≥ MAX_READ_CT` `ack` (dead-letter) and count it; accumulate `RunOnceSummary`; `console.log(JSON.stringify(summary))`; `process.exit(summary.messages_failed > 0 ? 1 : 0)`.
- `src/enrollment-backfill/types.ts` — shared types + constants (`VT = 60`, `MAX_READ_CT = 5`).

**Why this split:** the handler is unit-testable without the queue (pass a synthetic message), `run-once` is integration-testable against a real local queue, and there is exactly one place (`run-once`) that decides ack vs leave vs dead-letter.

---

## 6. Queue read / ack / retry strategy

Built on Block 09's `read_queue_once` / `pop_queue_once` plus the one ack wrapper from Trap D. **At-least-once with structural idempotency.**

| Step | Call | Behavior |
|---|---|---|
| Read | `read_queue_once('enrollment_events', VT)` | Returns at most one message with `msg_id`, `read_ct`, `message` and sets a `VT`-second visibility timeout. If empty → drain complete, exit 0. |
| Process | `backfill_enrollment_submissions(p_enrollment_id)` | One committed transaction (delivery locks + inserts). Idempotent. |
| Ack (success / no-op) | `delete_queue_message('enrollment_events', msg_id)` | Removes the message **after** the backfill transaction commits. |
| Retry (transient) | _(no delete)_ | Message reappears after `VT`; the next `run-once` re-reads and reprocesses (idempotent → safe). |
| Dead-letter (poison) | `delete_queue_message(...)` + loud log | Only when `read_ct ≥ MAX_READ_CT`; prevents infinite redelivery of a structurally-bad message. |

- **Ack-after-commit, never before.** A crash between commit and ack just causes a redelivery that backfills nothing new. A crash mid-process leaves the message invisible only for `VT`, then it returns — no event is lost.
- **`pop_queue_once` is not used in the live path** (it deletes on read → at-most-once → could drop an event on crash). It is available to tests for fast draining/cleanup.
- **`read_ct` is the dead-letter signal.** `read_queue_once` surfaces `read_ct`; `run-once` compares it to `MAX_READ_CT`.
- **Ordering / concurrency:** run-once processes messages sequentially. Two concurrent workers are safe (the per-delivery advisory lock + UNIQUE constraints serialize writes; the loser's inserts become `ON CONFLICT DO NOTHING` no-ops), but V1 ships a single sequential drain.

---

## 7. Transaction strategy, delivery locking, snapshot mapping, idempotency

All of the following live **inside** `public.backfill_enrollment_submissions(p_enrollment_id uuid)` — `SECURITY DEFINER`, `SET search_path = ''`, fully schema-qualified, granted to `service_role` (and `authenticated` only if a future API needs it; default `service_role`). One call = one transaction.

1. **Re-derive the actor.** `SELECT e.* FROM public.enrollments e WHERE e.id = p_enrollment_id`. Not found **or** `status <> 'active'` → return `outcome='noop_not_active'`, counts 0 (do **not** raise). Use the row's `student_id` and `batch_id` — **ignore** any event-supplied values.
2. **Find qualifying deliveries.** `SELECT d.id FROM public.assignment_deliveries d WHERE d.batch_id = v_enrollment.batch_id AND d.status = 'published' AND d.deadline > now() ORDER BY d.id ASC` (ascending `id` per the lock-ordering rule, `12-rls-design.md:1034`).
3. **For each delivery id, in ascending order:**
   a. `PERFORM private.lock_assignment_delivery(v_delivery_id);` (transaction-scoped advisory lock — Trap C).
   b. **Re-read under the lock**: `SELECT d.* FROM public.assignment_deliveries d WHERE d.id = v_delivery_id;` and re-verify `status='published' AND deadline > now()`. If it changed (closed/processing while we waited) → **skip** this delivery (`12-rls-design.md:1036`).
   c. **Insert the submission** (Trap-E idempotent):
      ```sql
      INSERT INTO public.submissions (student_id, assignment_delivery_id, teacher_id, batch_id, status)
      VALUES (v_enrollment.student_id, v_delivery.id, v_delivery.teacher_id, v_delivery.batch_id, 'not_started')
      ON CONFLICT (student_id, assignment_delivery_id) DO NOTHING
      RETURNING id INTO v_submission_id;
      ```
      If `v_submission_id IS NULL` (already existed), `SELECT` the existing id and count it as `submissions_existing`. The owner-column trigger (`a_enforce_submission_owner_columns`) validates `teacher_id`/`batch_id` against the delivery — sourcing them from the re-read `v_delivery` guarantees a pass.
   d. **Map the snapshot to questions** (Trap B + §9): normalize `v_delivery.questions_snapshot` to a question array; collect its `question_number`s; then
      ```sql
      INSERT INTO public.submission_answers
        (submission_id, assignment_question_id, teacher_id, batch_id, student_id, status, max_marks)
      SELECT v_submission_id, q.id, v_delivery.teacher_id, v_delivery.batch_id,
             v_enrollment.student_id, 'not_started', q.max_marks
      FROM public.assignment_questions q
      WHERE q.assignment_id = v_delivery.assignment_id
        AND q.is_selected = true
        AND q.question_number = ANY (v_snapshot_question_numbers)
      ON CONFLICT (submission_id, assignment_question_id) DO NOTHING;
      ```
      `max_marks` comes from `assignment_questions` → satisfies the positive-marks CHECK and the owner-column trigger's `max_marks` equality (Trap B). Then assert the inserted+existing answer count equals the snapshot question count; a shortfall means a snapshot `question_number` didn't resolve → raise `BACKFILL_SNAPSHOT_MISMATCH` (`errcode='23514'` or a custom message), rolling back the whole event.
4. **Return** `(outcome, deliveries_considered, submissions_created, submissions_existing, answers_created)`.

**Idempotency summary (Trap E):**
| Mechanism | Guarantees |
|---|---|
| `submissions_student_delivery_unique` + `ON CONFLICT DO NOTHING` | At most one submission per (student, delivery), regardless of how many duplicate events arrive. |
| `submission_answers_submission_question_unique` + `ON CONFLICT DO NOTHING` | At most one answer slot per (submission, question). |
| `private.lock_assignment_delivery` | Serializes backfill vs. (future) deadline-close on the same delivery; prevents racing into a closing delivery. |
| Re-derive from `enrollment_id` + active-check | A stale/duplicate event for a since-removed student is a clean no-op. |
| Read-with-vt + ack-after-commit (§6) | No event lost on crash; redelivery is a no-op. |

No "processed events" table is needed — the destination rows are the dedupe key.

---

## 8. Resolving "status = open" vs schema "published"

See **Trap A**. Canonical rule, used identically in the candidate query (step 2) and the post-lock re-check (step 3b):

```sql
status = 'published' AND deadline > now()
```

`'open'` from `design/99999-build-order.md:748` is documentation shorthand; the database has no such status. Excluded explicitly: `draft` (unreleased), `closed` / `completed` / `failed` (`12-rls-design.md:1019` forbids backfilling closed/completed), `held` / `processing` (a `batch_processing_runs` row is already counting work — injecting a late joiner mid-run would corrupt `pending_count`). This resolution is recorded in the classrooms/submissions compass updates (§11). If a future product decision wants a backfill grace window, that is a separate change (`12-rls-design.md:1021`), not this block.

---

## 9. Handling both `questions_snapshot` shapes

The RPC must read two shapes without branching app code:

- **Legacy flat array** (Block 12 `seedDelivery`, `helpers.ts:411`): a top-level JSON array
  `[{ "display_order": 1, "question_number": "1", "max_marks": 10 }, ...]`.
- **Block 22 `QuestionsSnapshot`** (`99999-build-order.md:872`): an object
  `{ "schema_version": 1, "questions": [ { "display_order", "question_number", "question_text", "max_marks" } ], "total_max_marks": N }`.

**Normalization (in SQL):**
```sql
v_questions :=
  case
    when jsonb_typeof(v_delivery.questions_snapshot) = 'array'
      then v_delivery.questions_snapshot
    when jsonb_typeof(v_delivery.questions_snapshot) = 'object'
      then coalesce(v_delivery.questions_snapshot -> 'questions', '[]'::jsonb)
    else '[]'::jsonb
  end;
```
Then `v_snapshot_question_numbers := ARRAY(SELECT jsonb_array_elements(v_questions) ->> 'question_number')`. If `v_questions` is empty for a `published` delivery whose assignment has selected questions, that is a `BACKFILL_SNAPSHOT_MISMATCH` (the snapshot should never be empty post-publish). Only `question_number` is read from the snapshot; `assignment_question_id` and `max_marks` always come from `assignment_questions` (Trap B). Reading by **`question_number`** (a stable business key) rather than `display_order` survives reordering and matches how both shapes and `delivery_grading_snapshot.per_question` key their questions.

---

## 10. Validation commands (PowerShell, from `D:\bujhchi`)

Local Supabase must be running (`pnpm db:start`, Docker up). Apply migration `017` with a reset.

```powershell
pnpm exec supabase db reset --workdir .   # re-applies all migrations incl. 017
pnpm db:types                              # regen generated types (new RPC signatures)

# Block 18 worker tests (real Supabase, service-role, seed helpers + real enrollment_events) — primary gate
$status = pnpm exec supabase status -o json | ConvertFrom-Json
$env:SUPABASE_SERVICE_ROLE_KEY = $status.SERVICE_ROLE_KEY
$env:SUPABASE_ANON_KEY = $status.ANON_KEY
$env:NEXT_PUBLIC_SUPABASE_URL = $status.API_URL
$env:NEXT_PUBLIC_SUPABASE_ANON_KEY = $status.ANON_KEY
pnpm --filter apps-worker test             # apps/worker/tests/enrollment-backfill.test.ts

# Optional manual drain against the live local queue
pnpm --filter apps-worker backfill:once

# Regression + repo-wide gates
pnpm rls:10                                # Block 10 classroom RLS unchanged (regression guard)
pnpm rls:11                                # Block 11 assignment/submission RLS unchanged (017 added no policy)
pnpm --filter apps-worker typecheck
pnpm typecheck
pnpm --filter @bujhchi/db typecheck
pnpm check:docs                            # doc-drift checker — must stay green after §11 edits
git diff --check
```

**Test-harness guidance for `enrollment-backfill.test.ts`:**
- Use `packages/db/seeds/helpers.ts` (`seedTeacher`, `seedStudent`, `seedBatch`, `seedAssignment`, `seedDelivery`) + a service client for setup. To produce a **real** event, either (a) drive the Block 17 accept path, or (b) directly `INSERT` an `active` enrollment and `pgmq.send('enrollment_events', <EnrollmentActivatedEvent>)` via the service client — the worker must behave identically. Prefer at least one test that uses the genuine Block 17 publish to prove end-to-end shape compatibility.
- Cover: happy backfill (counts + statuses + `max_marks` equality), no-op (closed/draft/past-deadline), idempotent re-run (no duplicates), 2 deliveries, both snapshot shapes (insert one delivery's `questions_snapshot` as a raw array, one as `{questions:[...]}`), removed-student no-op, and a poison `BACKFILL_SNAPSHOT_MISMATCH` reaching dead-letter after `MAX_READ_CT` reads.
- Clean up in `afterEach`: created submissions/answers, deliveries, assignments, enrollments, batches, Auth users (if Block 17 path used), and **drain the queue** (`pop_queue_once` in a loop) so tests don't leak messages.
- Migration `017` adds **no** RLS policies, so `rls:10`/`rls:11` run purely as regression guards that 017 didn't disturb Block 10/11. If 017 is found to need any table/policy change, that is out of scope → escalate to Monir.

---

## 11. Docs / registry updates after acceptance

- `docs/ai/block-status.md` — flip Block 18 to 🏁 with key output (`apps/worker` EnrollmentBackfillWorker + `backfill:once`, migration `017`); add `017_enrollment_backfill_rpc.sql` to the migrations table (functions-only row) and to the Functions/triggers list (note: `public.backfill_enrollment_submissions`, `private.lock_assignment_delivery` (shared, reused by Blocks 22/26), `public.delete_queue_message` queue-ack helper); move "Current position" to Block 19.
- `AGENTS.md` — record Block 18 complete, set Next = Block 19; add a Block 18 validation line (worker test + run-once).
- `docs/ai/compass/classrooms.md` — bump `last_verified` to `@ block-18`; under non_obvious_patterns note that **late-join backfill is now implemented** by the Block 18 worker consuming `enrollment_events` (was "Block 18 owns late-join backfill"); record the `published + deadline>now()` open-rule resolution (Trap A) and the re-derive-from-`enrollment_id`/active-only guard.
- `docs/ai/compass/submissions.md` — bump `last_verified` to `@ block-18`; under non_obvious_patterns add: backfill creates `not_started` `submissions` + `submission_answers` slots; idempotent via `UNIQUE(student_id, assignment_delivery_id)` + `UNIQUE(submission_id, assignment_question_id)` + `ON CONFLICT DO NOTHING`; `submission_answers.max_marks`/`assignment_question_id` sourced from `assignment_questions` (snapshot supplies only the `question_number` list).
- `docs/ai/compass/assignments.md` — bump `last_verified` to `@ block-18`; note `private.lock_assignment_delivery` is the shared delivery advisory-lock helper (created in 017; reused by publish/close), and that `questions_snapshot` is read in both legacy-array and `QuestionsSnapshot` shapes.
- `docs/ai/consumer-registry.yaml` — mark `pgmq:enrollment_events` and `@bujhchi/types:EnrollmentActivatedEvent` with Block 18 as the **live consumer** (was "consumes"/"Block 18 consumes"); register `worker:apps/worker EnrollmentBackfillWorker`, `db:backfill_enrollment_submissions`, `db:lock_assignment_delivery`, `db:delete_queue_message`. Bump header "Last updated" to `@ block-18`.
- `design/99999-build-order.md` — annotate Block 18 done-when: `status = 'open'` is realized as `status = 'published' AND deadline > now()` (Trap A). If any wording needs tightening to match, that edit overrides source-of-truth and **requires Monir's sign-off**.
- `apps/worker/README.md` — note the enrollment-backfill worker + `backfill:once` run-once entry, if the documented surface changed.
- Run `pnpm check:docs` green.

Do **not** commit unless Monir explicitly asks.

---

## 12. DB functions (behavioral summaries — migration 017)

### `private.lock_assignment_delivery(p_delivery_id uuid)` — returns `void`
`SECURITY DEFINER`, `SET search_path = ''`. Body: `perform pg_advisory_xact_lock(170742113, hashtext(p_delivery_id::text));` (two-`int4` form per `12-rls-design.md:1044`). `REVOKE ALL FROM public, anon; GRANT EXECUTE TO authenticated, service_role`. The single shared delivery-lock helper; Blocks 22/26 reuse it.

### `public.delete_queue_message(p_queue_name text, p_msg_id bigint)` — returns `boolean`
`SECURITY DEFINER`, `SET search_path = public, pgmq` (mirrors `read_queue_once`). Body: `select pgmq.delete(p_queue_name, p_msg_id);`. The ack wrapper missing from Block 09 (Trap D). `REVOKE ALL FROM public, anon; GRANT EXECUTE TO service_role` (worker-only ack).

### `public.backfill_enrollment_submissions(p_enrollment_id uuid)` — returns one row `(outcome text, deliveries_considered int, submissions_created int, submissions_existing int, answers_created int)`
`SECURITY DEFINER`, `SET search_path = ''`, fully schema-qualified, `plpgsql`. Logic exactly as §7: re-derive enrollment (no-op if missing/non-active) → list `published` future-deadline deliveries in ascending `id` → per delivery: lock, re-check, `INSERT … ON CONFLICT DO NOTHING` the submission, normalize snapshot (§9), insert answer slots from `assignment_questions` by `question_number`, assert count match (else `BACKFILL_SNAPSHOT_MISMATCH`) → return counts. **Never** reads `delivery_grading_snapshot` or mark-scheme text. `REVOKE ALL FROM public, anon; GRANT EXECUTE TO service_role`.

> Migration 017 adds **functions only**. It must not `create table`, alter constraints, add triggers, or change RLS. `pnpm check:docs` will see no new table; add 017 only to the Functions/triggers navigation list in `block-status.md`.

---

## 13. Implementer / reviewer notes

- **Service-role only, no JWT.** The worker never constructs a user JWT; the backfill RPC is `SECURITY DEFINER` granted to `service_role`. Keep the service-role key in the worker env exclusively.
- **Ack-after-commit.** Never `delete_queue_message` before the backfill RPC transaction commits. Never use `pop_queue_once` in the live path.
- **Re-derive everything from `enrollment_id`.** Treat event `student_id`/`batch_id` as untrusted hints; the `enrollments` row is authoritative.
- **`max_marks` and `assignment_question_id` come from `assignment_questions`** — never from the snapshot. This is what keeps the owner-column trigger green.
- **Lock before write, in ascending `id` order, re-check after lock.** This is the `12-rls-design.md` invariant Blocks 22/26 also obey via the same helper.
- **Idempotency is structural** — UNIQUE + `ON CONFLICT DO NOTHING`; do not add a processed-events table.
- **No daemon.** `run-once` drains and exits; vitest calls the handler directly.
- **Kimi review focus (Safety pass):**
  1. Can the worker ever create a submission for a **closed/completed/draft/held/processing** delivery, or one past deadline? (predicate + post-lock re-check.)
  2. Can a **duplicate or replayed** event ever create a second `submissions`/`submission_answers` row? (UNIQUE + `ON CONFLICT`.)
  3. Can an event be **lost** on worker crash? (read-with-vt + ack-after-commit; `pop` not used live.)
  4. Can a **poison message** loop forever? (`read_ct ≥ MAX_READ_CT` → dead-letter.)
  5. Does the worker ever read or expose **mark-scheme text** (`delivery_grading_snapshot`, `rubric_notes`)? It must not.
  6. Are `max_marks`/`assignment_question_id` sourced from `assignment_questions` (not the snapshot), so the owner-column trigger can't be bypassed?
  7. Does it backfill a student who is **no longer `active`** (removed between accept and processing)? It must no-op.
  8. Is any **user JWT** or client write path used? (Must be service-role + `SECURITY DEFINER` RPC only.)
  9. Are **both snapshot shapes** (legacy array + `{questions:[…]}`) handled, and is an unreadable/empty snapshot caught rather than silently skipped?
  10. Does migration 017 stay **functions-only** (no table/constraint/trigger/policy change), keeping `rls:10`/`rls:11` green?
