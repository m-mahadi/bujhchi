# Block 26 — Submit + Reopen + Deadline Auto-Submit Worker — Contract Pack

owner: Monir
mode: Hybrid Standard+Rigorous (submission state machine + scheduled auto-close + queue enqueue + cross-block finalize change)
depends_on: Block 25 (answer upload + finalize RPC), Block 22 (deliveries + submissions), Block 11 (submission RLS + owner triggers)
last_planned: 2026-06-02
status: contract (drives Codex blinded tests + Opus implementation)

> Students submit/reopen their own submission; a pg_cron job auto-closes overdue deliveries.
> A 60s grace window lets an in-flight finalize land just after auto-close. This block does NOT
> grade, charge credits, expose results, or create processing runs (Blocks 27/28).

---

## 1. Submission state machine (this block's slice)

`submissions.status` values (existing enum): `not_started`, `in_progress`, `submitted`, `locked_for_processing`, `results_ready`, `missed_not_submitted`.

Transitions owned here:
- **finalize an upload** (Block 25 RPC, extended): `not_started` → `in_progress` (a student who uploaded has work). Already-`in_progress`/`submitted` unchanged by finalize except the grace path below.
- **submit**: `not_started`|`in_progress` → `submitted` (`submitted_at = now()`). Idempotent if already `submitted`.
- **reopen**: `submitted` → `in_progress` (`reopen_count += 1`, `last_reopened_at = now()`).
- **auto-close** (cron): `in_progress` → `submitted` (`auto_submitted_at = now()`); `not_started` → `missed_not_submitted`. `submitted`/`locked_for_processing`/`results_ready` untouched.

"Open" delivery = `assignment_deliveries.status = 'published'` with `deadline > now()`. After deadline + auto-close, delivery is `closed` (`closed_at` set).

## 2. Endpoints

### POST /api/v1/submissions/:id/submit
- **Auth:** Bearer **student**; `Idempotency-Key` required.
- `:id` = submission id. Body: none required (empty object accepted).
- **Ownership:** submission must belong to caller (`submissions.student_id == auth student`); else 403 `FORBIDDEN`.
- **Window:** the delivery must be open (`status = 'published'` AND `deadline > now()`); else 409 `DELIVERY_CLOSED`.
- **Effect (RPC `public.student_submit_submission(uuid)`):** from `not_started`/`in_progress` → `submitted`, `submitted_at = now()`. If already `submitted`, idempotent success (no change). From `missed_not_submitted`/`locked_for_processing`/`results_ready` → 409 `DELIVERY_CLOSED` (not submittable).
- **200:** `{ submission_id: string, status: 'submitted', submitted_at: string }`.

### POST /api/v1/submissions/:id/reopen
- **Auth:** Bearer **student**; `Idempotency-Key` required.
- **Ownership:** else 403 `FORBIDDEN`.
- **Allowed only when** the submission is currently `submitted` AND the delivery is open (`status = 'published'` AND `deadline > now()`); otherwise 409 `REOPEN_NOT_ALLOWED` with **no** state change.
- **Effect (RPC `public.student_reopen_submission(uuid)`):** `submitted` → `in_progress`, `reopen_count += 1`, `last_reopened_at = now()`, `submitted_at = null`.
- **200:** `{ submission_id: string, status: 'in_progress', reopen_count: number }`.

## 3. Auto-close job (pg_cron, every minute)

`public.auto_close_overdue_deliveries()` — security definer, service_role only. For every `assignment_deliveries` with `status = 'published'` AND `deadline < now()`:
1. `submissions` for that delivery: `in_progress` → `submitted` (`auto_submitted_at = now()`); `not_started` → `missed_not_submitted`.
2. delivery → `closed`, `closed_at = now()`.
3. enqueue a `DeliveryClosedEvent` `{ delivery_id, teacher_id, closed_at }` to the `delivery_events` pgmq queue (`pgmq.send`).
Returns the count of deliveries closed. Scheduled via `cron.schedule('auto-close-overdue-deliveries', '* * * * *', $$select public.auto_close_overdue_deliveries()$$)`. Tests invoke the function directly (no waiting on cron).

## 4. Deadline boundary grace (modifies Block 25 finalize)

Add `answer_uploads.late_arrival boolean not null default false`.

`public.student_initiate_answer_upload(uuid, integer)` is also tightened here because Block 25 explicitly left deadline gating to Block 26:
- It must use the shared `private.lock_assignment_delivery(uuid)` lock before creating/replacing upload rows.
- It only succeeds while the delivery is open (`published` and `deadline > now()`).
- After close/deadline, it returns 409 `UPLOAD_WINDOW_CLOSED` and creates no `answer_uploads` / `answer_upload_images` rows. The 60s grace window is for already-initiated uploads reaching `finalize`, not for minting fresh signed URLs after close.

`public.student_finalize_answer_upload(uuid, integer)` is extended:
- If the delivery is **open** (`published`): normal finalize (existing behavior) AND bump the parent submission `not_started` → `in_progress`.
- Else if the delivery is **closed within the last 60 seconds** (`now() <= closed_at + interval '60 seconds'`) AND the parent submission is `submitted` with a non-null `auto_submitted_at` (i.e. it was `in_progress` at auto-close): **accept** — set `answer_uploads.uploaded_at`, set the answer's `submission_answers.status = 'uploaded'`, set `answer_uploads.late_arrival = true`; the submission stays `submitted`.
- Else (delivery closed > 60s ago, or the submission was `not_started`/`missed_not_submitted` at close): **reject** with 409 `UPLOAD_WINDOW_CLOSED`; no state change.
Ownership/`is_current`/`pages_uploaded` checks from Block 25 still apply first.

## 5. Error codes (standard `{ error: { code, message, request_id } }` body)

USE THESE EXACT STRINGS:

| Code | HTTP | When |
|---|---|---|
| `UNAUTHORIZED` | 401 | missing/invalid Bearer |
| `FORBIDDEN` | 403 | caller not a student, or does not own the submission (incl. non-existent) |
| `VALIDATION_FAILED` | 400 | malformed `:id` (non-uuid) |
| `DELIVERY_CLOSED` | 409 | submit when the delivery is not open / submission not in a submittable state |
| `REOPEN_NOT_ALLOWED` | 409 | reopen when not currently `submitted` or the delivery is closed/past deadline |
| `UPLOAD_WINDOW_CLOSED` | 409 | initiate after close/deadline, or finalize past the grace window |
| `IDEMPOTENCY_KEY_REQUIRED` | 400 | missing/invalid `Idempotency-Key` |
| `IDEMPOTENCY_KEY_REUSED` | 422 | same key, different body |
| `IDEMPOTENCY_IN_PROGRESS` | 409 | concurrent same-key request |
| `RATE_LIMIT_EXCEEDED` | 429 | per-IP limit |
| `INTERNAL_ERROR` | 500 | unexpected |

## 6. Done-when (observable; the test suite must cover)

1. submit on an owned `in_progress` (or `not_started`) submission of an open delivery → 200 `{ status: 'submitted' }`; row `status='submitted'`, `submitted_at` set.
2. submit then reopen (open delivery) → 200 `{ status: 'in_progress', reopen_count: 1 }`; row reflects it; submit again → `submitted` (reopen_count stays 1).
3. reopen when delivery deadline has passed (or never submitted) → 409 `REOPEN_NOT_ALLOWED`, status unchanged.
4. submit/reopen by a different student → 403; unauthenticated → 401; teacher → 403; missing Idempotency-Key → 400.
5. auto-close: a delivery with `deadline` in the past and one `in_progress` + one `not_started` submission → after `auto_close_overdue_deliveries()`: `in_progress`→`submitted` (`auto_submitted_at` set), `not_started`→`missed_not_submitted`, delivery `closed` (`closed_at` set), and exactly one `DeliveryClosedEvent` enqueued to `delivery_events` (`{delivery_id, teacher_id, closed_at}`). Running it again closes nothing (idempotent on already-closed).
6. finalize within 60s after auto-close, submission was `in_progress` at close → 200; `answer_uploads.late_arrival = true`; submission stays `submitted`.
7. finalize ~5 min after auto-close (closed_at well in the past) → 409 `UPLOAD_WINDOW_CLOSED`; finalize for a `missed_not_submitted` submission → 409 `UPLOAD_WINDOW_CLOSED`.
8. finalize while the delivery is still open → 200 and the parent submission becomes `in_progress`; `late_arrival = false`.

## 7. Out of scope
Grading, credits, processing runs, results, notifications, evidence read URLs. The `delivery_events` message is only enqueued (Block 27 consumes it).

## 8. Files
- `supabase/migrations/022_submission_lifecycle.sql` — `late_arrival` column; `student_submit_submission`, `student_reopen_submission`, `auto_close_overdue_deliveries` functions + cron schedule; CREATE OR REPLACE upload RPC behavior for deadline-gated initiate and finalize grace + in_progress bump.
- `packages/contracts/src/submissions.ts` — response types (+ trivial parsers if needed); export from index.
- `apps/web/src/lib/submissions/*` — handlers + rpc wrappers.
- `apps/web/src/app/api/v1/submissions/[id]/submit/route.ts`, `.../[id]/reopen/route.ts`.
- New error codes in `apps/web/src/lib/api/errors.ts`: `DELIVERY_CLOSED`, `REOPEN_NOT_ALLOWED`, `UPLOAD_WINDOW_CLOSED`; map `UPLOAD_WINDOW_CLOSED` from both upload initiate and finalize.
- Tests: `apps/web/tests/submissions.test.ts` (authored by Codex, blinded from the implementer).
