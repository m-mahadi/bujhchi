import { pathToFileURL } from "node:url";

import { ack, readOnce } from "../lib/queue.js";
import { createServiceClient } from "../lib/supabase.js";
import { handleNotificationEvent, isFailure } from "./handler.js";
import { resolveDefaultPushSender } from "./push-sender.js";
import {
  MAX_MESSAGES_PER_RUN,
  MAX_READ_CT,
  NOTIFICATION_EVENTS_QUEUE,
  VT,
  type NotificationWorkerDeps,
  type NotificationWorkerRunOnceSummary,
} from "./types.js";

export async function runNotificationWorkerOnce(
  deps: Partial<NotificationWorkerDeps> = {},
): Promise<NotificationWorkerRunOnceSummary> {
  const supabase = deps.supabase ?? createServiceClient();
  const resolvedDeps: NotificationWorkerDeps = {
    supabase,
    pushSender: deps.pushSender ?? resolveDefaultPushSender(),
    ...(deps.now ? { now: deps.now } : {}),
  };

  const summary: NotificationWorkerRunOnceSummary = {
    messages_read: 0,
    messages_acked: 0,
    messages_failed: 0,
    diagnoses_generated: 0,
    notifications_created: 0,
  };

  for (let i = 0; i < MAX_MESSAGES_PER_RUN; i += 1) {
    const row = await readOnce(resolvedDeps.supabase, NOTIFICATION_EVENTS_QUEUE, VT);
    if (!row) {
      break;
    }

    summary.messages_read += 1;

    const result = await handleNotificationEvent(resolvedDeps, row.message);

    if (result.kind === "success") {
      if (result.diagnosis_generated) {
        summary.diagnoses_generated += 1;
      }
      summary.notifications_created += result.notifications_created ?? 0;
      await ack(resolvedDeps.supabase, NOTIFICATION_EVENTS_QUEUE, row.msg_id);
      summary.messages_acked += 1;
      continue;
    }

    // Retryable failure. Leave it visible until reads are exhausted, then ack
    // with an alert — the run was already released by Block 28, so a missing
    // diagnosis is recoverable by manual rerun, never a stuck delivery.
    if (isFailure(result) && row.read_ct >= MAX_READ_CT) {
      console.error(
        JSON.stringify({
          level: "alert",
          at: "notification-worker",
          code: result.code,
          delivery_id: result.delivery_id ?? null,
          read_ct: row.read_ct,
          note: "class diagnosis generation exhausted retries; manual rerun required",
        }),
      );
      await ack(resolvedDeps.supabase, NOTIFICATION_EVENTS_QUEUE, row.msg_id);
      summary.messages_acked += 1;
      continue;
    }

    summary.messages_failed += 1;
  }

  return summary;
}

async function main(): Promise<void> {
  const summary = await runNotificationWorkerOnce();
  console.log(JSON.stringify(summary));
  process.exit(summary.messages_failed > 0 ? 1 : 0);
}

const isMain =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMain) {
  main().catch((error) => {
    console.error(
      JSON.stringify({
        level: "fatal",
        at: "notification-worker",
        error: error instanceof Error ? error.name : "UnknownError",
      }),
    );
    process.exit(1);
  });
}
