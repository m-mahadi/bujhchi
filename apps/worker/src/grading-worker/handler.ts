import {
  decideGradingPath,
  grade as realGradeDefault,
  instrumentGrader,
  type ProviderCallContext,
} from "@bujhchi/grading";
import type { GradeResult, Grader, GradingContext } from "@bujhchi/types";

import { asWorkerRpcClient } from "../lib/rpc.js";
import {
  GRADING_MODEL_ID,
  GRADING_PROMPT_VERSION,
  resolveRealGradingModelId,
  type AnswerImageRef,
  type GradingFailureCode,
  type GradingJobPayload,
  type GradingWorkerDeps,
  type GradingWorkerFailure,
  type GradingWorkerResult,
} from "./types.js";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

function parseJob(message: unknown): GradingJobPayload | null {
  if (!message || typeof message !== "object") {
    return null;
  }

  const candidate = message as Partial<GradingJobPayload>;
  if (
    candidate.job_type !== undefined &&
    candidate.job_type !== "grade_assignment_answer_upload"
  ) {
    return null;
  }

  if (
    !isUuid(candidate.run_id) ||
    !isUuid(candidate.submission_answer_id) ||
    !isUuid(candidate.answer_upload_id)
  ) {
    return null;
  }

  return {
    run_id: candidate.run_id,
    submission_answer_id: candidate.submission_answer_id,
    answer_upload_id: candidate.answer_upload_id,
    correlation_id:
      typeof candidate.correlation_id === "string" ? candidate.correlation_id : null,
    ...(typeof candidate.worker_job_id === "string"
      ? { worker_job_id: candidate.worker_job_id }
      : {}),
  };
}

function failure(
  code: GradingWorkerFailure["code"],
  retryable: boolean,
  job: GradingJobPayload | null,
  correlationId: string | null,
  message?: string,
): GradingWorkerFailure {
  return {
    kind: "failure",
    code,
    retryable,
    correlation_id: correlationId,
    ...(job ? { run_id: job.run_id, answer_upload_id: job.answer_upload_id, submission_answer_id: job.submission_answer_id } : {}),
    ...(message ? { message } : {}),
  };
}

function mapOutcomeType(result: GradeResult): string {
  return result.outcome_type;
}

export async function handleGradingJob(
  deps: GradingWorkerDeps,
  message: unknown,
  correlationId?: string,
): Promise<GradingWorkerResult> {
  const job = parseJob(message);
  const corr =
    job?.correlation_id ?? (correlationId ? correlationId : null);

  if (!job) {
    return failure("MALFORMED_JOB", false, null, corr);
  }

  const client = asWorkerRpcClient(deps.supabase);

  // 1. Load the grading context (server-side; mark scheme never leaves the DB
  //    except as the in-memory GradingContext below).
  const ctxResult = await client.rpc("load_grading_job_context", {
    p_run_id: job.run_id,
    p_answer_upload_id: job.answer_upload_id,
    p_submission_answer_id: job.submission_answer_id,
  });

  if (ctxResult.error) {
    if (ctxResult.error.code === "P2804" || ctxResult.error.message.includes("SNAPSHOT_QUESTION_NOT_FOUND")) {
      return failure("SNAPSHOT_QUESTION_NOT_FOUND", false, job, corr, ctxResult.error.message);
    }
    return failure("TRANSIENT_DB_ERROR", true, job, corr, ctxResult.error.message);
  }

  const ctx = (ctxResult.data ?? [])[0];
  if (!ctx || !ctx.actionable) {
    return {
      kind: "success",
      outcome: "not_actionable",
      run_completed: false,
      run_id: job.run_id,
      answer_upload_id: job.answer_upload_id,
      submission_answer_id: job.submission_answer_id,
      correlation_id: corr,
    };
  }

  // 2. Fetch answer images via the injected fetcher.
  const images: AnswerImageRef[] = ctx.image_paths ?? [];
  let answerImages: Buffer[];
  try {
    answerImages = await deps.imageFetcher(images);
  } catch (error) {
    return failure(
      "IMAGE_FETCH_FAILED",
      true,
      job,
      corr,
      error instanceof Error ? error.message : String(error),
    );
  }

  // 3. Grade (pure adapter; never throws in the fake/real grader, but guard
  //    against an unexpected throw and classify it as retryable).
  const gradingContext: GradingContext = {
    question_text: ctx.question_text ?? "",
    question_max_marks: ctx.question_max_marks ?? 0,
    mark_scheme_text: ctx.mark_scheme_text ?? "",
    answer_images: answerImages,
    prompt_version: GRADING_PROMPT_VERSION,
    model_id: GRADING_MODEL_ID,
  };
  let activeGradingContext = gradingContext;

  // Block 36 (additive): when the optional flag/kill deps are present, select
  // the grading path. When NONE are present, this whole block is skipped and the
  // grader is exactly `deps.grader` (the committed default path is unchanged).
  let grader: Grader = deps.grader;
  if (deps.killSwitch || deps.isRealGradingEnabledFor) {
    let teacherId: string;
    try {
      const runRead = await client
        .from("batch_processing_runs")
        .select("teacher_id")
        .eq("id", job.run_id)
        .maybeSingle();

      if (runRead.error) {
        return failure("TRANSIENT_DB_ERROR", true, job, corr, runRead.error.message);
      }

      const resolved = runRead.data?.teacher_id;
      if (typeof resolved !== "string") {
        return failure("GRADING_RUN_NOT_FOUND", false, job, corr, "run teacher_id missing");
      }
      teacherId = resolved;
    } catch (error) {
      return failure(
        "TRANSIENT_DB_ERROR",
        true,
        job,
        corr,
        error instanceof Error ? error.message : String(error),
      );
    }

    const killSwitch = deps.killSwitch?.() ?? false;
    let realEnabled = false;
    if (deps.isRealGradingEnabledFor) {
      try {
        realEnabled = await deps.isRealGradingEnabledFor(teacherId);
      } catch (error) {
        return failure(
          "TRANSIENT_DB_ERROR",
          true,
          job,
          corr,
          error instanceof Error ? error.message : String(error),
        );
      }
    }

    const path = decideGradingPath({ killSwitch, realEnabled });

    if (path === "killed") {
      // Force dead-letter: records system_failure + advances/releases the run.
      return failure("PROVIDER_KILLED", false, job, corr);
    }

    if (path === "real" && deps.recordProviderCall) {
      activeGradingContext = {
        ...gradingContext,
        model_id: resolveRealGradingModelId(),
      };
      const providerCallContext: ProviderCallContext = {
        feature: "assignment_grading",
        request_id: corr,
        worker_job_id: job.worker_job_id ?? null,
        teacher_id: teacherId,
        student_id: null,
        batch_id: null,
        assignment_delivery_id: null,
        batch_processing_run_id: job.run_id,
        answer_upload_id: job.answer_upload_id,
        prompt_version: GRADING_PROMPT_VERSION,
        model_id: activeGradingContext.model_id,
      };
      grader = instrumentGrader(deps.realGrader ?? realGradeDefault, providerCallContext, {
        recordProviderCall: deps.recordProviderCall,
        ...(deps.onCostAlert ? { onCostAlert: deps.onCostAlert } : {}),
      });
    }
  }

  let grade: GradeResult;
  try {
    grade = await grader(activeGradingContext);
  } catch (error) {
    return failure(
      "GRADER_UNAVAILABLE",
      true,
      job,
      corr,
      error instanceof Error ? error.message : String(error),
    );
  }

  // 4-6. Persist + decrement + release-when-done, atomically.
  const marks = Math.round(Number.isFinite(grade.marks_awarded) ? grade.marks_awarded : 0);
  const completion = await client.rpc("complete_grading_job", {
    p_run_id: job.run_id,
    p_answer_upload_id: job.answer_upload_id,
    p_submission_answer_id: job.submission_answer_id,
    p_outcome_type: mapOutcomeType(grade),
    p_marks_awarded: marks,
    p_student_feedback: grade.feedback_student ?? "",
    p_teacher_feedback: grade.feedback_teacher ?? "",
    p_tags: (grade.tags ?? []) as unknown as never,
    p_subpart_breakdown: (grade.subpart_breakdown ?? []) as unknown as never,
    p_raw_model_output: (grade.raw_model_output ?? {}) as unknown as never,
    p_confidence_score: Number.isFinite(grade.confidence_score)
      ? grade.confidence_score
      : null,
    p_prompt_version: GRADING_PROMPT_VERSION,
    p_model_id: activeGradingContext.model_id,
    p_correlation_id: corr,
  });

  if (completion.error) {
    const code = completion.error.code;
    if (code === "P2801" || completion.error.message.includes("GRADING_RUN_NOT_FOUND")) {
      return failure("GRADING_RUN_NOT_FOUND", false, job, corr, completion.error.message);
    }
    if (code === "P2802" || completion.error.message.includes("INVALID_GRADE_OUTCOME")) {
      return failure("INVALID_GRADE_OUTCOME", false, job, corr, completion.error.message);
    }
    if (code === "P2803" || completion.error.message.includes("WORKER_JOB_NOT_FOUND")) {
      return failure("WORKER_JOB_NOT_FOUND", true, job, corr, completion.error.message);
    }
    return failure("COMPLETE_GRADING_JOB_FAILED", true, job, corr, completion.error.message);
  }

  const row = (completion.data ?? [])[0];
  if (!row) {
    return failure("COMPLETE_GRADING_JOB_FAILED", true, job, corr, "complete RPC returned no rows");
  }

  return {
    kind: "success",
    outcome: row.outcome as never,
    run_completed: row.run_completed,
    run_id: job.run_id,
    answer_upload_id: job.answer_upload_id,
    submission_answer_id: job.submission_answer_id,
    correlation_id: corr,
    delivery_id: row.assignment_delivery_id,
    teacher_id: row.teacher_id,
    completed_at: row.completed_at,
  };
}

export function isFailure(
  result: GradingWorkerResult,
): result is GradingWorkerFailure {
  return result.kind === "failure";
}

export function shouldAck(result: GradingWorkerResult): boolean {
  return result.kind === "success" || (isFailure(result) && !result.retryable);
}

export function shouldDeadLetter(
  result: GradingWorkerResult,
  readCt: number,
  maxReadCt: number,
): boolean {
  return isFailure(result) && result.retryable && readCt >= maxReadCt;
}

// Non-retryable failures that nonetheless correspond to a real, counted
// worker_jobs row (the run exists and is processing). These must be dead-lettered
// immediately — acking without advancing pending_count would strand the run
// forever. Retrying them is pointless (they fail identically), so we do not wait
// for the read threshold.
const FORCED_DEAD_LETTER_CODES = new Set<GradingFailureCode>([
  "INVALID_GRADE_OUTCOME",
  "SNAPSHOT_QUESTION_NOT_FOUND",
  "PROVIDER_KILLED",
]);

export function requiresForcedDeadLetter(result: GradingWorkerResult): boolean {
  return (
    isFailure(result) &&
    !result.retryable &&
    FORCED_DEAD_LETTER_CODES.has(result.code) &&
    Boolean(result.run_id && result.answer_upload_id && result.submission_answer_id)
  );
}
