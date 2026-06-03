# Block 38 — Push tokens + result-ready/held notifications (mini-spec)

- **Block:** 38 · **Mode:** 🟢 Lean · **Type:** worker · **Depends on:** 15, 27, 28, 34
- **Conductor:** Monir routed to Claude (Claude implements; independent review still owed).

## Goal

1. Mobile clients register an Expo push token.
2. The existing notification worker (Block 30) also **sends sanitized push notifications**:
   - **run completed** (Block 28 release → `notification_events`): push the batch's teacher **and** every student with a submission.
   - **run held** (Block 27 holds a run for inactive plan / insufficient credits): push the teacher.
3. Push payloads carry **only event type + IDs** — never marks, names, feedback, or storage paths.

**No migration.** Reuses `push_tokens` + `notifications` (migration 007) and the generic `public.enqueue_run_completed_event(jsonb)` send (migration 024, which is just `pgmq.send('notification_events', …)`).

## 1. Push token registration API

`POST /api/v1/push/register` — any **active** authenticated teacher or student.

Request:
```ts
interface RegisterPushTokenRequest {
  expo_push_token: string;          // non-empty
  platform: "android" | "ios";
  app_version: string;              // non-empty
}
```

Behavior:
- Resolve the active user via the existing bearer-session/role helper (`resolveAppRole`); reject non-teacher/student or inactive with 401/403 consistent with sibling routes.
- Upsert into `push_tokens` keyed by the unique `(user_id, expo_push_token)`: insert with `user_id = session auth user id`, `platform`, `app_version`, `last_seen_at = now()`; on conflict update `platform`, `app_version`, `last_seen_at`, `updated_at`. Use the service client with the explicit `user_id` (consistent with other server writes).
- Validation: 422 on bad/empty token, bad platform, or empty app_version. 200/201 with `{ ok: true }` on success. No secrets/PII in the response.

## 2. Notification worker push fanout

Extend `apps/worker/src/notification-worker/`. Add an injected **PushSender** port; the committed default is a no-op/recording **fake** (no network). A real Expo adapter is env-gated and unexercised in tests (same pattern as the grader/provider seam).

```ts
interface PushMessage {
  expo_push_token: string;
  title: string;                    // generic, sanitized (e.g. "Results ready")
  body?: string;                    // generic, sanitized; optional
  data: { type: string; target_table: string; target_id: string; secondary_target_id?: string };
}
interface PushSender { send(messages: PushMessage[]): Promise<void>; }
```

### Event discrimination (`notification_events`)
- `{ event_type: "run_held", run_id, delivery_id, … }` → **held** path.
- otherwise `{ run_id, delivery_id }` with no `event_type` (or `event_type: "run_completed"`) → **completed** path (back-compat with Block 28's emit).
- anything else → ignored/acked.

### Completed path
After the existing class-diagnosis step, run the push fanout **on every delivery of the event** (so a partial fanout completes on redelivery), each recipient gated by an idempotency check:
- **Teacher:** resolve `assignment_deliveries.teacher_id → teachers.auth_user_id`. Notify with `type = "batch_results_ready"`, `entity_type = "assignment_delivery"`, `entity_id = delivery_id`, metadata `{ type: "batch_results_ready", target_table: "assignment_deliveries", target_id: delivery_id }`.
- **Students:** for each `submissions.student_id → students.auth_user_id` with a submission on this delivery, notify with `type = "assignment_feedback_ready"`, `entity_type = "submission"`, `entity_id = submission_id`, metadata `{ type: "assignment_feedback_ready", target_table: "submissions", target_id: submission_id }`.

### Held path
- Resolve teacher from the held event's `delivery_id` (`assignment_deliveries.teacher_id`) or the run's `teacher_id`. Notify with `type = "batch_held"`, `entity_type = "batch_processing_run"`, `entity_id = run_id`, metadata `{ type: "batch_held", target_table: "batch_processing_runs", target_id: run_id }`.

### Per-recipient idempotency (no migration / no new unique index)
Before inserting a notification + sending a push for `(auth_user_id, type, entity_id)`, check whether a `notifications` row with that `user_id` + `type` + `entity_id` already exists; if so skip both. This makes the fanout safe under pgmq at-least-once redelivery without a schema change.

### Insert + send order
Insert the `notifications` row (service role — `authenticated` has no INSERT on `notifications`), then collect the recipient's `push_tokens` and call `pushSender.send`. Push send is **best-effort**: a `PushSender` failure must NOT fail the worker message (log/alert; the durable `notifications` row is the record of truth). DB read/insert failures are `TRANSIENT_DB_ERROR` (retryable), matching the existing handler.

**Allowlist guard:** `notifications.metadata` only permits keys `type`, `target_table`, `target_id`, `secondary_target_id` (007 check constraint). `title`/`body` must be static generic strings — no names, marks, or paths.

## 3. Processing worker emits the held event

In `apps/worker/src/processing-worker/`, when a run is **newly** held (`created && run_status` starts with `held_`), enqueue `{ event_type: "run_held", run_id, delivery_id, run_status }` to `notification_events` via `enqueue_run_completed_event(jsonb)` (best-effort; emission failure logs but does not fail the already-correct hold). Emitting only on `created` keeps it once-per-hold.

## Allowed paths
- `apps/web/src/app/api/v1/push/register/route.ts` (new) + `apps/web/src/lib/push/register.ts` (new handler)
- `apps/worker/src/notification-worker/{handler,types,run-once}.ts` (modify) + a new `push-sender.ts` (port + fake) and `notify.ts` (fanout helpers) under that dir
- `apps/worker/src/processing-worker/{handler,run-once}.ts` (modify — held emission only)
- tests under `apps/worker/tests/` and `apps/web/tests/`

## Non-goals / deferred
- The real Expo push HTTP adapter is coded behind the port but env-gated/unexercised (no creds in CI).
- No on-device verification in this env (the "Done when" device check is a staging step).
- No new migration, RLS change, or touching grading/processing RPCs.

## Validation
```
pnpm --filter apps-worker test
pnpm --filter apps-worker typecheck
pnpm --filter apps-web test     # push register route tests
pnpm typecheck
pnpm check:docs
git diff --check
```
DB-integration tests self-bootstrap env via `supabase status`; if Docker/local Supabase is unavailable, say which checks were skipped.
