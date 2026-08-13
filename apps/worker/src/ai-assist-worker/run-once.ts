import { fakeGrade, grade } from "@bujhchi/grading";

import { createStorageImageFetcher } from "../grading-worker/image-fetcher.js";
import { resolveRealGradingModelId } from "../grading-worker/types.js";
import { ack, readOnce } from "../lib/queue.js";
import { createServiceClient } from "../lib/supabase.js";
import { handleAiAssistJob, type AiAssistDeps } from "./handler.js";

export const AI_ASSIST_QUEUE = "ai_assist_grading_jobs";

export async function runAiAssistWorkerOnce(deps: Partial<AiAssistDeps> = {}) {
  const supabase = deps.supabase ?? createServiceClient();
  const useReal = process.env.USE_REAL_GRADING === "true";
  const resolved: AiAssistDeps = {
    supabase,
    grader: deps.grader ?? (useReal ? grade : fakeGrade),
    imageFetcher: deps.imageFetcher ?? createStorageImageFetcher(supabase),
    modelId: deps.modelId ?? (useReal ? resolveRealGradingModelId() : "fake-grade"),
  };
  const summary = { messages_read: 0, messages_acked: 0, messages_failed: 0 };
  for (let index = 0; index < 25; index += 1) {
    const row = await readOnce(supabase, AI_ASSIST_QUEUE, 300); if (!row) break;
    summary.messages_read += 1;
    const result = await handleAiAssistJob(resolved, row.message);
    if (result.kind === "success" || !result.retryable || row.read_ct >= 3) { await ack(supabase, AI_ASSIST_QUEUE, row.msg_id); summary.messages_acked += 1; }
    else summary.messages_failed += 1;
  }
  return summary;
}
