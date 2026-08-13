import type { ServiceClient } from "../lib/supabase.js";
import type { PushMessage, PushSender } from "./push-sender.js";

/**
 * A resolved push/notification recipient. `user_id` is the auth.users id (the
 * same id stored on `notifications.user_id` and `push_tokens.user_id`).
 */
export interface NotifyRecipient {
  user_id: string;
  user_type: "teacher" | "student";
  type: string;
  title: string;
  body?: string;
  entity_type: string;
  entity_id: string;
  metadata: {
    type: string;
    target_table: string;
    target_id: string;
    secondary_target_id?: string;
  };
}

export class NotifyDbError extends Error {}

/**
 * Notifies a single recipient: idempotency check, durable `notifications` insert
 * (service role), then a best-effort push.
 *
 * Returns whether a new notification row was inserted (false when the
 * idempotency check short-circuits a redelivery). DB read/insert failures throw
 * `NotifyDbError` so the caller can map them to a retryable TRANSIENT_DB_ERROR.
 * Push-send failures are swallowed: the durable row is the record of truth.
 */
export async function notifyRecipient(
  supabase: ServiceClient,
  pushSender: PushSender,
  recipient: NotifyRecipient,
): Promise<boolean> {
  // Per-recipient idempotency without a new unique index: skip if a row with the
  // same (user_id, type, entity_id) already exists (safe under at-least-once
  // pgmq redelivery).
  const existing = await supabase
    .from("notifications")
    .select("id")
    .eq("user_id", recipient.user_id)
    .eq("type", recipient.type)
    .eq("entity_id", recipient.entity_id)
    .limit(1)
    .maybeSingle();
  if (existing.error) {
    throw new NotifyDbError(existing.error.message);
  }
  if (existing.data) {
    return false;
  }

  const inserted = await supabase
    .from("notifications")
    .insert({
      user_id: recipient.user_id,
      user_type: recipient.user_type,
      type: recipient.type,
      title: recipient.title,
      ...(recipient.body ? { body: recipient.body } : {}),
      entity_type: recipient.entity_type,
      entity_id: recipient.entity_id,
      metadata: recipient.metadata,
    });
  if (inserted.error) {
    throw new NotifyDbError(inserted.error.message);
  }

  // Best-effort push. Collect the recipient's tokens and send; never let a token
  // read or a PushSender throw fail the worker message.
  try {
    const tokens = await supabase
      .from("push_tokens")
      .select("expo_push_token")
      .eq("user_id", recipient.user_id);
    if (tokens.error) {
      throw new Error(tokens.error.message);
    }
    const messages: PushMessage[] = (tokens.data ?? []).map((row) => ({
      expo_push_token: row.expo_push_token,
      title: recipient.title,
      ...(recipient.body ? { body: recipient.body } : {}),
      data: recipient.metadata,
    }));
    if (messages.length > 0) {
      await pushSender.send(messages);
    }
  } catch (error) {
    console.error(
      JSON.stringify({
        level: "warn",
        at: "notification-worker",
        note: "push send failed (best-effort); notification row persisted",
        type: recipient.type,
        error: error instanceof Error ? error.name : "UnknownError",
      }),
    );
  }

  return true;
}
