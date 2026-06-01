import { pathToFileURL } from "node:url";

import { createServiceClient } from "../lib/supabase.js";
import { ack, readOnce } from "../lib/queue.js";
import {
  isFailure,
  processMessage,
  shouldAckSuccess,
  shouldDeadLetter,
} from "./handler.js";
import {
  ENROLLMENT_EVENTS_QUEUE,
  MAX_MESSAGES_PER_RUN,
  MAX_READ_CT,
  type RunOnceSummary,
  VT,
} from "./types.js";

export async function runEnrollmentBackfillOnce(
  client = createServiceClient(),
): Promise<RunOnceSummary> {
  const summary: RunOnceSummary = {
    messages_read: 0,
    messages_acked: 0,
    messages_failed: 0,
    messages_dead_lettered: 0,
  };

  for (let i = 0; i < MAX_MESSAGES_PER_RUN; i += 1) {
    const row = await readOnce(client, ENROLLMENT_EVENTS_QUEUE, VT);
    if (!row) {
      break;
    }

    summary.messages_read += 1;

    const result = await processMessage(client, row.message);
    if (shouldAckSuccess(result)) {
      await ack(client, ENROLLMENT_EVENTS_QUEUE, row.msg_id);
      summary.messages_acked += 1;
      continue;
    }

    if (shouldDeadLetter(result, row.read_ct, MAX_READ_CT)) {
      await ack(client, ENROLLMENT_EVENTS_QUEUE, row.msg_id);
      summary.messages_dead_lettered += 1;
      if (isFailure(result)) {
        console.error(
          JSON.stringify({
            level: "error",
            event: "dead_letter",
            msg_id: row.msg_id,
            read_ct: row.read_ct,
            code: result.code,
            enrollment_id: result.enrollment_id ?? null,
          }),
        );
      }
      continue;
    }

    summary.messages_failed += 1;
  }

  return summary;
}

async function main(): Promise<void> {
  const summary = await runEnrollmentBackfillOnce();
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
