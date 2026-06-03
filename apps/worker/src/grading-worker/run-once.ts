import { pathToFileURL } from "node:url";

import type { Json } from "@bujhchi/db";
import { fakeGrade, grade, type CostAlert } from "@bujhchi/grading";

import { asWorkerRpcClient } from "../lib/rpc.js";
import { ack, readOnce, type RawQueueRow } from "../lib/queue.js";
import { createServiceClient } from "../lib/supabase.js";
import {
  handleGradingJob,
  isFailure,
  requiresForcedDeadLetter,
  shouldAck,
  shouldDeadLetter,
} from "./handler.js";
import {
  isGradingKillSwitchOn,
  isRealGradingEnabledFor,
} from "./feature-flags.js";
import { createStorageImageFetcher } from "./image-fetcher.js";
import { recordProviderCall } from "./provider-call-recorder.js";
import {
  GRADING_JOBS_QUEUE,
  MAX_MESSAGES_PER_RUN,
  MAX_READ_CT,
  VT,
  type GradingWorkerDeps,
  type GradingWorkerFailure,
  type GradingWorkerRunOnceSummary,
  type GradingWorkerSuccess,
} from "./types.js";

// Map the stable failure code to the dead-letter reason recorded on the answer.
// Only PROVIDER_KILLED has a contract-mandated reason string (provider_killed);
// every other code passes through unchanged (committed behavior).
function deadLetterReason(code: string): string {
  return code === "PROVIDER_KILLED" ? "provider_killed" : code;
}

// Structured cost-alert log: ids + cost only, no PII (Failure Taxonomy
// do_not_leak: teacher PII). teacher_id is an opaque uuid, not PII text.
function logCostAlert(alert: CostAlert): void {
  console.warn(
    JSON.stringify({
      level: "warn",
      at: "ai_cost_alert",
      estimated_cost_micros: alert.estimated_cost_micros,
      baseline_micros: alert.baseline_micros,
      threshold_micros: alert.threshold_micros,
      feature: alert.context.feature,
      batch_processing_run_id: alert.context.batch_processing_run_id ?? null,
      answer_upload_id: alert.context.answer_upload_id ?? null,
    }),
  );
}

async function emitRunCompleted(
  deps: GradingWorkerDeps,
  event: {
    run_id: string;
    delivery_id: string;
    teacher_id: string;
    completed_at: string;
  },
): Promise<void> {
  const message: Json = {
    run_id: event.run_id,
    delivery_id: event.delivery_id,
    teacher_id: event.teacher_id,
    completed_at: event.completed_at,
  };

  const { error } = await asWorkerRpcClient(deps.supabase).rpc(
    "enqueue_run_completed_event",
    { p_message: message },
  );

  if (error) {
    // Non-fatal: the run is committed as completed; recovery is downstream.
    console.error(
      JSON.stringify({ level: "error", at: "enqueue_run_completed_event", code: error.code ?? null }),
    );
  }
}

async function deadLetter(
  deps: GradingWorkerDeps,
  row: RawQueueRow,
  result: GradingWorkerFailure,
): Promise<void> {
  const client = asWorkerRpcClient(deps.supabase);

  if (result.run_id && result.answer_upload_id && result.submission_answer_id) {
    const { data, error } = await client.rpc("dead_letter_grading_job", {
      p_run_id: result.run_id,
      p_answer_upload_id: result.answer_upload_id,
      p_submission_answer_id: result.submission_answer_id,
      p_reason: deadLetterReason(result.code),
      p_correlation_id: result.correlation_id,
    });

    if (error) {
      throw error;
    }

    const completion = (data ?? [])[0];
    if (completion?.run_completed && completion.completed_at) {
      await emitRunCompleted(deps, {
        run_id: result.run_id,
        delivery_id: completion.assignment_delivery_id,
        teacher_id: completion.teacher_id,
        completed_at: completion.completed_at,
      });
    }
  }

  // Redacted diagnostic: ids + stable code only, never grader output or paths.
  const diagnostic: Json = {
    msg_id: row.msg_id,
    read_ct: row.read_ct,
    code: result.code,
    run_id: result.run_id ?? null,
    answer_upload_id: result.answer_upload_id ?? null,
    correlation_id: result.correlation_id,
  };

  const enqueue = await client.rpc("enqueue_grading_job_dead_letter", {
    p_message: diagnostic,
  });
  if (enqueue.error) {
    throw enqueue.error;
  }
}

export async function runGradingWorkerOnce(
  deps: Partial<GradingWorkerDeps> = {},
): Promise<GradingWorkerRunOnceSummary> {
  const supabase = deps.supabase ?? createServiceClient();
  const resolvedDeps: GradingWorkerDeps = {
    supabase,
    grader: deps.grader ?? fakeGrade,
    imageFetcher: deps.imageFetcher ?? createStorageImageFetcher(supabase),
    ...(deps.now ? { now: deps.now } : {}),
    // Block 36 real-path deps wired from env for production. The `deps`
    // overrides still win for tests (each falls back only when not provided).
    realGrader: deps.realGrader ?? grade,
    isRealGradingEnabledFor:
      deps.isRealGradingEnabledFor ?? ((t) => isRealGradingEnabledFor(supabase, t)),
    killSwitch: deps.killSwitch ?? isGradingKillSwitchOn,
    recordProviderCall: deps.recordProviderCall ?? recordProviderCall(supabase),
    onCostAlert: deps.onCostAlert ?? logCostAlert,
  };

  const summary: GradingWorkerRunOnceSummary = {
    messages_read: 0,
    messages_acked: 0,
    messages_failed: 0,
    messages_dead_lettered: 0,
    runs_completed: 0,
  };

  for (let i = 0; i < MAX_MESSAGES_PER_RUN; i += 1) {
    const row = await readOnce(resolvedDeps.supabase, GRADING_JOBS_QUEUE, VT);
    if (!row) {
      break;
    }

    summary.messages_read += 1;

    const result = await handleGradingJob(resolvedDeps, row.message);

    if (result.kind === "success" && result.run_completed && result.completed_at) {
      const success = result as GradingWorkerSuccess;
      await emitRunCompleted(resolvedDeps, {
        run_id: success.run_id,
        delivery_id: success.delivery_id ?? "",
        teacher_id: success.teacher_id ?? "",
        completed_at: success.completed_at ?? "",
      });
      summary.runs_completed += 1;
    }

    // Dead-letter when either (a) a retryable failure has exhausted its reads,
    // or (b) a non-retryable failure still maps to a real counted job — the
    // latter MUST advance the run or it strands forever.
    if (
      requiresForcedDeadLetter(result) ||
      shouldDeadLetter(result, row.read_ct, MAX_READ_CT)
    ) {
      if (isFailure(result)) {
        await deadLetter(resolvedDeps, row, result);
      }
      await ack(resolvedDeps.supabase, GRADING_JOBS_QUEUE, row.msg_id);
      summary.messages_dead_lettered += 1;
      continue;
    }

    if (shouldAck(result)) {
      await ack(resolvedDeps.supabase, GRADING_JOBS_QUEUE, row.msg_id);
      summary.messages_acked += 1;
      continue;
    }

    // Retryable failure below the read threshold: leave it visible for retry.
    summary.messages_failed += 1;
  }

  return summary;
}

async function main(): Promise<void> {
  const summary = await runGradingWorkerOnce();
  console.log(JSON.stringify(summary));
  process.exit(summary.messages_failed > 0 ? 1 : 0);
}

const isMain =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMain) {
  main().catch((error) => {
    // Never dump raw provider/DB error text (may carry SQLSTATE, table names,
    // or query fragments). Log only the error class for triage.
    console.error(
      JSON.stringify({
        level: "fatal",
        at: "grading-worker",
        error: error instanceof Error ? error.name : "UnknownError",
      }),
    );
    process.exit(1);
  });
}
