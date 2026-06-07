import { pathToFileURL } from "node:url";

import type { Json } from "@bujhchi/db";
import { fakeGrade, grade } from "@bujhchi/grading";

import { createStorageImageFetcher } from "../grading-worker/image-fetcher.js";
import { resolveRealGradingModelId } from "../grading-worker/types.js";
import { ack, readOnce, type RawQueueRow } from "../lib/queue.js";
import { asWorkerRpcClient } from "../lib/rpc.js";
import { createServiceClient } from "../lib/supabase.js";
import {
  handleSelfPracticeGradingJob,
  isFailure,
  requiresForcedDeadLetter,
  shouldAck,
  shouldDeadLetter,
} from "./handler.js";
import {
  MAX_MESSAGES_PER_RUN,
  MAX_READ_CT,
  SELF_PRACTICE_GRADING_JOBS_QUEUE,
  VT,
  type SelfPracticeGradingRunOnceSummary,
  type SelfPracticeGradingWorkerDeps,
  type SelfPracticeGradingWorkerFailure,
} from "./types.js";

async function deadLetter(
  deps: SelfPracticeGradingWorkerDeps,
  row: RawQueueRow,
  result: SelfPracticeGradingWorkerFailure,
): Promise<void> {
  const client = asWorkerRpcClient(deps.supabase);

  if (result.answer_upload_id) {
    const { error } = await client.rpc("dead_letter_self_practice_grading_job", {
      p_answer_upload_id: result.answer_upload_id,
      p_reason: result.code,
    });
    if (error) {
      throw error;
    }
  }

  // Redacted diagnostic: ids + stable code only, never grader output or paths.
  const diagnostic: Json = {
    msg_id: row.msg_id,
    read_ct: row.read_ct,
    code: result.code,
    answer_upload_id: result.answer_upload_id ?? null,
  };
  const enqueue = await client.rpc("enqueue_self_practice_grading_dead_letter", {
    p_message: diagnostic,
  });
  if (enqueue.error) {
    throw enqueue.error;
  }
}

export async function runSelfPracticeGradingWorkerOnce(
  deps: Partial<SelfPracticeGradingWorkerDeps> = {},
): Promise<SelfPracticeGradingRunOnceSummary> {
  const supabase = deps.supabase ?? createServiceClient();
  // Self-practice grading now uses the SAME real grader as teacher deliveries
  // (gemini-3.1-flash-lite) when USE_REAL_GRADING is on; otherwise the fake
  // grader for local/CI. Tests still inject their own grader.
  const useRealGrading = process.env.USE_REAL_GRADING === "true";
  const resolvedDeps: SelfPracticeGradingWorkerDeps = {
    supabase,
    grader: deps.grader ?? (useRealGrading ? grade : fakeGrade),
    imageFetcher: deps.imageFetcher ?? createStorageImageFetcher(supabase),
    modelId: deps.modelId ?? (useRealGrading ? resolveRealGradingModelId() : undefined),
  };

  const summary: SelfPracticeGradingRunOnceSummary = {
    messages_read: 0,
    messages_acked: 0,
    messages_failed: 0,
    messages_dead_lettered: 0,
  };

  for (let i = 0; i < MAX_MESSAGES_PER_RUN; i += 1) {
    const row = await readOnce(resolvedDeps.supabase, SELF_PRACTICE_GRADING_JOBS_QUEUE, VT);
    if (!row) {
      break;
    }
    summary.messages_read += 1;

    const result = await handleSelfPracticeGradingJob(resolvedDeps, row.message);

    if (
      requiresForcedDeadLetter(result) ||
      shouldDeadLetter(result, row.read_ct, MAX_READ_CT)
    ) {
      if (isFailure(result)) {
        await deadLetter(resolvedDeps, row, result);
      }
      await ack(resolvedDeps.supabase, SELF_PRACTICE_GRADING_JOBS_QUEUE, row.msg_id);
      summary.messages_dead_lettered += 1;
      continue;
    }

    if (shouldAck(result)) {
      await ack(resolvedDeps.supabase, SELF_PRACTICE_GRADING_JOBS_QUEUE, row.msg_id);
      summary.messages_acked += 1;
      continue;
    }

    // Retryable failure below the read threshold: leave it visible for retry.
    summary.messages_failed += 1;
  }

  return summary;
}

async function main(): Promise<void> {
  const summary = await runSelfPracticeGradingWorkerOnce();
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
        at: "self-practice-grading-worker",
        error: error instanceof Error ? error.name : "UnknownError",
      }),
    );
    process.exit(1);
  });
}
