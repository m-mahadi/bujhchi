import type { GradeResult, GradingContext } from "@bujhchi/types";

import type { AnswerImageRef } from "../grading-worker/types.js";
import { asWorkerRpcClient } from "../lib/rpc.js";
import {
  SELF_PRACTICE_GRADING_MODEL_ID,
  SELF_PRACTICE_GRADING_PROMPT_VERSION,
  type SelfPracticeGradingJobPayload,
  type SelfPracticeGradingWorkerDeps,
  type SelfPracticeGradingWorkerFailure,
  type SelfPracticeGradingWorkerResult,
} from "./types.js";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

function parseJob(message: unknown): SelfPracticeGradingJobPayload | null {
  if (!message || typeof message !== "object") {
    return null;
  }
  const candidate = message as Partial<SelfPracticeGradingJobPayload> & { job_type?: unknown };
  if (
    candidate.job_type !== undefined &&
    candidate.job_type !== "grade_self_practice_answer_upload"
  ) {
    return null;
  }
  if (
    !isUuid(candidate.self_practice_session_id) ||
    !isUuid(candidate.self_practice_answer_id) ||
    !isUuid(candidate.answer_upload_id)
  ) {
    return null;
  }
  return {
    self_practice_session_id: candidate.self_practice_session_id,
    self_practice_answer_id: candidate.self_practice_answer_id,
    answer_upload_id: candidate.answer_upload_id,
    student_id: typeof candidate.student_id === "string" ? candidate.student_id : null,
  };
}

function failure(
  code: SelfPracticeGradingWorkerFailure["code"],
  retryable: boolean,
  answerUploadId: string | null,
  message?: string,
): SelfPracticeGradingWorkerFailure {
  return {
    kind: "failure",
    code,
    retryable,
    answer_upload_id: answerUploadId,
    ...(message ? { message } : {}),
  };
}

export async function handleSelfPracticeGradingJob(
  deps: SelfPracticeGradingWorkerDeps,
  message: unknown,
): Promise<SelfPracticeGradingWorkerResult> {
  const job = parseJob(message);
  if (!job) {
    return failure("MALFORMED_JOB", false, null);
  }

  const client = asWorkerRpcClient(deps.supabase);

  // 1. Load context (mark scheme never leaves the DB except as this in-memory
  //    GradingContext).
  const ctxResult = await client.rpc("load_self_practice_grading_context", {
    p_answer_upload_id: job.answer_upload_id,
  });

  if (ctxResult.error) {
    if (
      ctxResult.error.code === "P3604" ||
      ctxResult.error.message.includes("SELF_PRACTICE_QUESTION_NOT_FOUND")
    ) {
      return failure("SELF_PRACTICE_QUESTION_NOT_FOUND", false, job.answer_upload_id, ctxResult.error.message);
    }
    return failure("TRANSIENT_DB_ERROR", true, job.answer_upload_id, ctxResult.error.message);
  }

  const ctx = (ctxResult.data ?? [])[0];
  if (!ctx || !ctx.actionable) {
    return { kind: "success", outcome: "not_actionable", answer_upload_id: job.answer_upload_id };
  }

  // 2. Fetch answer images.
  const images: AnswerImageRef[] = (ctx.image_paths ?? []) as AnswerImageRef[];
  let answerImages: Buffer[];
  try {
    answerImages = await deps.imageFetcher(images);
  } catch (error) {
    return failure(
      "IMAGE_FETCH_FAILED",
      true,
      job.answer_upload_id,
      error instanceof Error ? error.message : String(error),
    );
  }

  // 3. Grade.
  const modelId = deps.modelId ?? SELF_PRACTICE_GRADING_MODEL_ID;
  const gradingContext: GradingContext = {
    question_text: ctx.question_text ?? "",
    question_max_marks: ctx.question_max_marks ?? 0,
    mark_scheme_text: ctx.mark_scheme_text ?? "",
    answer_images: answerImages,
    prompt_version: SELF_PRACTICE_GRADING_PROMPT_VERSION,
    model_id: modelId,
  };

  let grade: GradeResult;
  try {
    grade = await deps.grader(gradingContext);
  } catch (error) {
    return failure(
      "GRADER_UNAVAILABLE",
      true,
      job.answer_upload_id,
      error instanceof Error ? error.message : String(error),
    );
  }

  // 4. Persist + release immediately.
  const marks = Math.round(Number.isFinite(grade.marks_awarded) ? grade.marks_awarded : 0);
  const completion = await client.rpc("complete_self_practice_grading_job", {
    p_answer_upload_id: job.answer_upload_id,
    p_outcome_type: grade.outcome_type,
    p_marks_awarded: marks,
    p_student_feedback: grade.feedback_student ?? "",
    p_teacher_feedback: grade.feedback_teacher ?? "",
    p_tags: (grade.tags ?? []) as unknown as never,
    p_subpart_breakdown: (grade.subpart_breakdown ?? []) as unknown as never,
    p_raw_model_output: (grade.raw_model_output ?? {}) as unknown as never,
    p_confidence_score: Number.isFinite(grade.confidence_score) ? grade.confidence_score : null,
    p_prompt_version: SELF_PRACTICE_GRADING_PROMPT_VERSION,
    p_model_id: modelId,
  });

  if (completion.error) {
    const code = completion.error.code;
    if (code === "P3605" || completion.error.message.includes("INVALID_GRADE_OUTCOME")) {
      return failure("INVALID_GRADE_OUTCOME", false, job.answer_upload_id, completion.error.message);
    }
    if (code === "P3606" || completion.error.message.includes("SELF_PRACTICE_UPLOAD_NOT_FOUND")) {
      return failure("SELF_PRACTICE_UPLOAD_NOT_FOUND", false, job.answer_upload_id, completion.error.message);
    }
    return failure("COMPLETE_FAILED", true, job.answer_upload_id, completion.error.message);
  }

  const row = (completion.data ?? [])[0];
  if (!row) {
    return failure("COMPLETE_FAILED", true, job.answer_upload_id, "complete RPC returned no rows");
  }

  return { kind: "success", outcome: row.outcome as never, answer_upload_id: job.answer_upload_id };
}

export function isFailure(
  result: SelfPracticeGradingWorkerResult,
): result is SelfPracticeGradingWorkerFailure {
  return result.kind === "failure";
}

export function shouldAck(result: SelfPracticeGradingWorkerResult): boolean {
  return result.kind === "success" || (isFailure(result) && !result.retryable);
}

export function shouldDeadLetter(
  result: SelfPracticeGradingWorkerResult,
  readCt: number,
  maxReadCt: number,
): boolean {
  return isFailure(result) && result.retryable && readCt >= maxReadCt;
}

// Non-retryable failures that still correspond to a real answer that must be
// settled (otherwise it stays 'uploaded' forever and the student never sees a
// terminal state). These are dead-lettered immediately.
const FORCED_DEAD_LETTER_CODES = new Set<SelfPracticeGradingWorkerFailure["code"]>([
  "INVALID_GRADE_OUTCOME",
  "SELF_PRACTICE_QUESTION_NOT_FOUND",
]);

export function requiresForcedDeadLetter(result: SelfPracticeGradingWorkerResult): boolean {
  return (
    isFailure(result) &&
    !result.retryable &&
    FORCED_DEAD_LETTER_CODES.has(result.code) &&
    Boolean(result.answer_upload_id)
  );
}
