import { pathToFileURL } from "node:url";

import { fakeGrade, grade } from "@bujhchi/grading";

import { createStorageImageFetcher } from "../grading-worker/image-fetcher.js";
import { resolveRealGradingModelId } from "../grading-worker/types.js";
import { ack, readOnce } from "../lib/queue.js";
import { createServiceClient } from "../lib/supabase.js";
import { resolveDefaultPushSender } from "../notification-worker/push-sender.js";
import { handleLiveGradingJob, isFailure, shouldAck, shouldDeadLetter } from "./handler.js";
import {
  LIVE_GRADING_JOBS_QUEUE,
  MAX_MESSAGES_PER_RUN,
  MAX_READ_CT,
  VT,
  type LiveGradingRunOnceSummary,
  type LiveGradingWorkerDeps,
} from "./types.js";

export async function runLiveGradingWorkerOnce(
  deps: Partial<LiveGradingWorkerDeps> = {},
): Promise<LiveGradingRunOnceSummary> {
  const supabase = deps.supabase ?? createServiceClient();
  const useRealGrading = process.env.USE_REAL_GRADING === "true";
  const resolvedDeps: LiveGradingWorkerDeps = {
    supabase,
    grader: deps.grader ?? (useRealGrading ? grade : fakeGrade),
    imageFetcher: deps.imageFetcher ?? createStorageImageFetcher(supabase),
    pushSender: deps.pushSender ?? resolveDefaultPushSender(),
    modelId: deps.modelId ?? (useRealGrading ? resolveRealGradingModelId() : undefined),
    // Fake grading (local/CI) never spends real teacher credits.
    chargeCredit: deps.chargeCredit ?? useRealGrading,
  };

  const summary: LiveGradingRunOnceSummary = {
    messages_read: 0,
    messages_acked: 0,
    messages_failed: 0,
    messages_dead_lettered: 0,
  };

  for (let i = 0; i < MAX_MESSAGES_PER_RUN; i += 1) {
    const row = await readOnce(resolvedDeps.supabase, LIVE_GRADING_JOBS_QUEUE, VT);
    if (!row) {
      break;
    }
    summary.messages_read += 1;

    const result = await handleLiveGradingJob(resolvedDeps, row.message);

    if (shouldDeadLetter(result, row.read_ct, MAX_READ_CT)) {
      // Live grading is best-effort: dropping the job leaves the answer in
      // 'uploaded', and the deadline batch run grades it instead. No terminal
      // failure state, no dead-letter queue — the run IS the safety net.
      if (isFailure(result)) {
        console.log(
          JSON.stringify({
            at: "live-grading-worker",
            level: "warn",
            msg: "dropping job after max reads; deadline run will grade it",
            code: result.code,
            answer_upload_id: result.answer_upload_id,
          }),
        );
      }
      await ack(resolvedDeps.supabase, LIVE_GRADING_JOBS_QUEUE, row.msg_id);
      summary.messages_dead_lettered += 1;
      continue;
    }

    if (shouldAck(result)) {
      await ack(resolvedDeps.supabase, LIVE_GRADING_JOBS_QUEUE, row.msg_id);
      summary.messages_acked += 1;
      continue;
    }

    // Retryable failure below the read threshold: leave it visible for retry.
    summary.messages_failed += 1;
  }

  return summary;
}

async function main(): Promise<void> {
  const summary = await runLiveGradingWorkerOnce();
  console.log(JSON.stringify(summary));
  process.exit(summary.messages_failed > 0 ? 1 : 0);
}

const isMain =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMain) {
  main().catch((error) => {
    console.error(
      JSON.stringify({
        level: "fatal",
        at: "live-grading-worker",
        error: error instanceof Error ? error.name : "UnknownError",
      }),
    );
    process.exit(1);
  });
}
