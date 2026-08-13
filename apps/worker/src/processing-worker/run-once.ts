import { pathToFileURL } from "node:url";

import type { Json } from "@bujhchi/db";
import { realCreditChecker } from "@bujhchi/credits";

import { asWorkerRpcClient } from "../lib/rpc.js";
import { ack, readOnce, type RawQueueRow } from "../lib/queue.js";
import { createServiceClient } from "../lib/supabase.js";
import {
  handleDeliveryClosedEvent,
  isFailure,
  shouldAck,
  shouldDeadLetter,
} from "./handler.js";
import {
  DELIVERY_EVENTS_QUEUE,
  MAX_MESSAGES_PER_RUN,
  MAX_READ_CT,
  type ProcessingWorkerDeps,
  type ProcessingWorkerFailure,
  type ProcessingWorkerResult,
  type ProcessingWorkerRunOnceSummary,
  VT,
} from "./types.js";

/**
 * Best-effort: when a run is newly held, enqueue a `run_held` notification event
 * so the notification worker can push the teacher. Emitting only on `created`
 * keeps it once-per-hold. An emission failure logs but must not fail the
 * already-correct hold.
 */
async function emitHeldEventIfNew(
  deps: ProcessingWorkerDeps,
  result: ProcessingWorkerResult,
): Promise<void> {
  if (
    result.kind !== "success" ||
    !result.created ||
    !result.run_status.startsWith("held_")
  ) {
    return;
  }

  try {
    const { error } = await asWorkerRpcClient(deps.supabase).rpc("enqueue_run_completed_event", {
      p_message: {
        event_type: "run_held",
        run_id: result.run_id,
        delivery_id: result.delivery_id,
        run_status: result.run_status,
      },
    });
    if (error) {
      throw new Error(error.message);
    }
  } catch (error) {
    console.error(
      JSON.stringify({
        level: "warn",
        at: "processing-worker",
        note: "run_held notification emission failed (best-effort); hold is unaffected",
        delivery_id: result.delivery_id,
        run_id: result.run_id,
        error: error instanceof Error ? error.name : "UnknownError",
      }),
    );
  }
}

async function sendDeadLetter(
  deps: ProcessingWorkerDeps,
  row: RawQueueRow,
  result: ProcessingWorkerFailure,
): Promise<void> {
  const message: Json = {
    msg_id: row.msg_id,
    read_ct: row.read_ct,
    code: result.code,
    delivery_id: result.delivery_id ?? null,
    message: result.message ?? null,
    original_message: row.message as Json,
  };

  const { error } = await asWorkerRpcClient(deps.supabase).rpc(
    "enqueue_processing_worker_dead_letter",
    {
      p_message: message,
    },
  );

  if (error) {
    throw error;
  }
}

export async function runProcessingWorkerOnce(
  deps: Partial<ProcessingWorkerDeps> = {},
): Promise<ProcessingWorkerRunOnceSummary> {
  const resolvedDeps: ProcessingWorkerDeps = {
    supabase: deps.supabase ?? createServiceClient(),
    creditChecker: deps.creditChecker ?? realCreditChecker,
    ...(deps.now ? { now: deps.now } : {}),
  };
  const summary: ProcessingWorkerRunOnceSummary = {
    messages_read: 0,
    messages_acked: 0,
    messages_failed: 0,
    messages_deferred: 0,
    messages_dead_lettered: 0,
  };

  for (let i = 0; i < MAX_MESSAGES_PER_RUN; i += 1) {
    const row = await readOnce(resolvedDeps.supabase, DELIVERY_EVENTS_QUEUE, VT);
    if (!row) {
      break;
    }

    summary.messages_read += 1;

    const result = await handleDeliveryClosedEvent(resolvedDeps, row.message);
    if (shouldAck(result)) {
      await emitHeldEventIfNew(resolvedDeps, result);
      await ack(resolvedDeps.supabase, DELIVERY_EVENTS_QUEUE, row.msg_id);
      summary.messages_acked += 1;
      continue;
    }

    if (shouldDeadLetter(result, row.read_ct, MAX_READ_CT)) {
      if (isFailure(result)) {
        await sendDeadLetter(resolvedDeps, row, result);
      }
      await ack(resolvedDeps.supabase, DELIVERY_EVENTS_QUEUE, row.msg_id);
      summary.messages_dead_lettered += 1;
      continue;
    }

    if (isFailure(result) && result.code === "DELIVERY_GRACE_WINDOW_ACTIVE") {
      summary.messages_deferred += 1;
      continue;
    }

    summary.messages_failed += 1;
  }

  return summary;
}

async function main(): Promise<void> {
  const summary = await runProcessingWorkerOnce();
  console.log(JSON.stringify(summary));
  process.exit(summary.messages_failed > 0 ? 1 : 0);
}

const isMain =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMain) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  });
}
