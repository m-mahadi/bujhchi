# notifications

owner: Monir
lifecycle: rls_complete
blast_radius_unit: notification fanout, recipient privacy, and support visibility
last_verified: 2026-06-02 @ block-28

## purpose

Owns notification eligibility, payload redaction rules, delivery intent, and push token registration. The transport adapter (Expo Push API) is in `packages/integrations` and is built in Block 38.

## schema_tables

All in `supabase/migrations/007_admin_and_notify.sql`:

| Table | Purpose |
|-------|---------|
| `notifications` | In-app notification record. `metadata` is strictly key-limited by a DB check constraint — only `type`, `target_table`, `target_id`, `secondary_target_id` are allowed. No marks, names, feedback, or file paths in metadata. |
| `push_tokens` | Expo push token registration. `UNIQUE (user_id, expo_push_token)`. `platform` CHECK (`android`, `ios`). |

Key constraints:
- `notifications.metadata` — enforced by `public.jsonb_has_only_keys()` helper function; rejects any key outside the allowlist at the DB layer
- `notifications.user_type` CHECK (`teacher`, `student`, `admin`)
- `push_tokens`: `platform` CHECK (`android`, `ios`)

PGMQ queues (in `supabase/migrations/008_queue.sql`):
- `notification_events` — Block 28 publishes `RunCompletedEvent` here after results release; Block 38's notification worker consumes it

## public_surface

- `packages/domain/src/notifications/index.ts` — no verified domain symbols yet (placeholder).
- `notifications` and `push_tokens` DB tables are the stable surface for Block 38.
- Block 11 RLS lets active users read their own notifications, update only `read_at`, and own their push tokens. Admins can read support rows; suspended/revoked users see nothing.

## allowed_dependencies

- `@bujhchi/types`
- `@bujhchi/shared`

## forbidden_dependencies

- `@bujhchi/db` from pure domain code
- push/email provider SDKs in domain logic
- UI-only presentation helpers

## key_files

- `supabase/migrations/007_admin_and_notify.sql`
- `supabase/migrations/008_queue.sql` (`notification_events` queue)
- `supabase/migrations/013_rls_payments_notify_admin.sql`
- `packages/db/tests/smoke-09.mjs` (proves metadata allowlist check)
- `packages/db/tests/rls-11.mjs`
- `packages/domain/src/notifications/index.ts`
- `design/11-database-schema.md` — notifications section
- `design/99999-build-order.md` Block 38

## non_obvious_patterns

- **Notification metadata is strictly allowlisted at the DB layer.** The `jsonb_has_only_keys()` check function rejects any metadata object with a key outside `['type', 'target_table', 'target_id', 'secondary_target_id']`. This is a privacy and security invariant: marks, student names, feedback text, payment details, and file paths must never appear in notification rows.
- **Client notification updates are read-at-only.** Block 11 trigger rejects changes to title/body/type/entity/metadata/user fields from non-service roles.
- **Push tokens are direct owner-scoped client state.** Active users may insert/update/delete only rows where `user_id = auth.uid()`; spoofing another user id is blocked by RLS.
- **Notification payload sanitization is not optional.** The Expo push payload (Block 38) must be equally sanitized — only event type and IDs.
- **`notifications` rows are durable product state**, not ephemeral transport records. A notification row records that the event happened and who should see it; the push delivery adapter is a separate concern.
- **Block 28 enqueues `RunCompletedEvent` post-commit**, not inside the grading transaction. If the enqueue fails, the run is already committed as `completed`; Block 28 documents this event-loss window and Block 38 should add a recovery sweep or dedupe key before notification consumers are live.

## common_modification_recipes

- Keep notification intent and redaction in domain rules, not in transport-specific adapters.
- Add stable notification surfaces deliberately and register consumers when they appear.
- Update this compass after any notification payload contract changes.

## what_breaks_if_wrong

Users can receive the wrong message, see sensitive data, or miss important delivery and processing events.
