import type { GradeResult, GradingContext } from "@bujhchi/types";

import type { AnswerImageRef } from "../grading-worker/types.js";
import { asWorkerRpcClient } from "../lib/rpc.js";
import { notifyRecipient } from "../notification-worker/notify.js";
import { createFakePushSender } from "../notification-worker/push-sender.js";
import {
  LIVE_GRADING_FAKE_MODEL_ID,
  LIVE_GRADING_PROMPT_VERSION,
  type LiveGradingJobPayload,
  type LiveGradingWorkerDeps,
  type LiveGradingWorkerFailure,
  type LiveGradingWorkerResult,
} from "./types.js";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

function parseJob(message: unknown): LiveGradingJobPayload | null {
  if (!message || typeof message !== "object") {
    return null;
  }
  const candidate = message as Partial<LiveGradingJobPayload> & { job_type?: unknown };
  if (
    candidate.job_type !== undefined &&
    candidate.job_type !== "live_grade_assignment_answer"
  ) {
    return null;
  }
  if (!isUuid(candidate.answer_upload_id) || !isUuid(candidate.submission_answer_id)) {
    return null;
  }
  return {
    answer_upload_id: candidate.answer_upload_id,
    submission_answer_id: candidate.submission_answer_id,
  };
}

function failure(
  code: LiveGradingWorkerFailure["code"],
  retryable: boolean,
  answerUploadId: string | null,
  message?: string,
): LiveGradingWorkerFailure {
  return {
    kind: "failure",
    code,
    retryable,
    answer_upload_id: answerUploadId,
    ...(message ? { message } : {}),
  };
}

export async function handleLiveGradingJob(
  deps: LiveGradingWorkerDeps,
  message: unknown,
): Promise<LiveGradingWorkerResult> {
  const job = parseJob(message);
  if (!job) {
    return failure("MALFORMED_JOB", false, null);
  }

  const client = asWorkerRpcClient(deps.supabase);

  // 1. Load context (mark scheme stays in the DB except as this in-memory ctx).
  const ctxResult = await client.rpc("load_live_grading_context", {
    p_answer_upload_id: job.answer_upload_id,
  });

  if (ctxResult.error) {
    if (
      ctxResult.error.code === "P3701" ||
      ctxResult.error.message.includes("SNAPSHOT_QUESTION_NOT_FOUND")
    ) {
      return failure("SNAPSHOT_QUESTION_NOT_FOUND", false, job.answer_upload_id, ctxResult.error.message);
    }
    return failure("TRANSIENT_DB_ERROR", true, job.answer_upload_id, ctxResult.error.message);
  }

  const ctx = (ctxResult.data ?? [])[0];
  if (!ctx || !ctx.actionable) {
    // Stale (re-scan replaced the upload) or the batch run took over — the
    // answer is owned by another path, nothing to do here.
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
  const modelId = deps.modelId ?? LIVE_GRADING_FAKE_MODEL_ID;
  const gradingContext: GradingContext = {
    question_text: ctx.question_text ?? "",
    question_max_marks: ctx.question_max_marks ?? 0,
    mark_scheme_text: ctx.mark_scheme_text ?? "",
    answer_images: answerImages,
    prompt_version: LIVE_GRADING_PROMPT_VERSION,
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

  // 4. Persist atomically (advisory-locked against the batch run; spends 1
  //    credit per graded outcome when chargeCredit is on).
  const marks = Math.round(Number.isFinite(grade.marks_awarded) ? grade.marks_awarded : 0);
  const completion = await client.rpc("complete_live_grading", {
    p_answer_upload_id: job.answer_upload_id,
    p_outcome_type: grade.outcome_type,
    p_marks_awarded: marks,
    p_student_feedback: grade.feedback_student ?? "",
    p_teacher_feedback: grade.feedback_teacher ?? "",
    p_tags: (grade.tags ?? []) as unknown as never,
    p_subpart_breakdown: (grade.subpart_breakdown ?? []) as unknown as never,
    p_raw_model_output: (grade.raw_model_output ?? {}) as unknown as never,
    p_confidence_score: Number.isFinite(grade.confidence_score) ? grade.confidence_score : null,
    p_prompt_version: LIVE_GRADING_PROMPT_VERSION,
    p_model_id: modelId,
    p_charge_credit: deps.chargeCredit,
  });

  if (completion.error) {
    const code = completion.error.code;
    if (code === "P3702" || completion.error.message.includes("INVALID_GRADE_OUTCOME")) {
      return failure("INVALID_GRADE_OUTCOME", false, job.answer_upload_id, completion.error.message);
    }
    if (code === "P3703" || completion.error.message.includes("LIVE_UPLOAD_NOT_FOUND")) {
      return failure("LIVE_UPLOAD_NOT_FOUND", false, job.answer_upload_id, completion.error.message);
    }
    return failure("COMPLETE_FAILED", true, job.answer_upload_id, completion.error.message);
  }

  const row = (completion.data ?? [])[0];
  if (!row) {
    return failure("COMPLETE_FAILED", true, job.answer_upload_id, "complete RPC returned no rows");
  }

  if (row.outcome === "insufficient_credits") {
    // The job is still acked (the deadline batch run is the retry path), but the
    // teacher must hear about it NOW: silently waiting for the deadline leaves the
    // student staring at "Marking..." with nobody told to top up.
    await notifyTeacherCreditsExhausted(deps, job.submission_answer_id);
  } else {
    await notifyIfSubmissionFeedbackReady(deps, job.submission_answer_id);
  }

  return { kind: "success", outcome: row.outcome as never, answer_upload_id: job.answer_upload_id };
}

/**
 * Best-effort, once per delivery (notifyRecipient dedupes on user+type+entity):
 * tell the teacher live grading is paused because they are out of answer checks.
 */
async function notifyTeacherCreditsExhausted(
  deps: LiveGradingWorkerDeps,
  submissionAnswerId: string,
): Promise<void> {
  try {
    const answer = await deps.supabase
      .from("submission_answers")
      .select("teacher_id, submission_id")
      .eq("id", submissionAnswerId)
      .maybeSingle();
    if (answer.error || !answer.data) return;

    const [teacher, submission] = await Promise.all([
      deps.supabase
        .from("teachers")
        .select("auth_user_id")
        .eq("id", answer.data.teacher_id)
        .maybeSingle(),
      deps.supabase
        .from("submissions")
        .select("assignment_delivery_id")
        .eq("id", answer.data.submission_id)
        .maybeSingle(),
    ]);
    if (teacher.error || !teacher.data?.auth_user_id) return;
    if (submission.error || !submission.data) return;

    await notifyRecipient(deps.supabase, deps.pushSender ?? createFakePushSender(), {
      user_id: teacher.data.auth_user_id,
      user_type: "teacher",
      type: "credits_exhausted",
      title: "Out of answer checks",
      body: "Live marking is paused until you top up. Unmarked answers will wait for the deadline run.",
      entity_type: "assignment_delivery",
      entity_id: submission.data.assignment_delivery_id,
      metadata: {
        type: "credits_exhausted",
        target_table: "assignment_deliveries",
        target_id: submission.data.assignment_delivery_id,
      },
    });
  } catch (error) {
    console.error(
      JSON.stringify({
        level: "warn",
        at: "live-grading-worker",
        note: "credits_exhausted notification failed (best-effort)",
        error: error instanceof Error ? error.name : "UnknownError",
      }),
    );
  }
}

async function notifyIfSubmissionFeedbackReady(
  deps: LiveGradingWorkerDeps,
  submissionAnswerId: string,
): Promise<void> {
  try {
    const answer = await deps.supabase
      .from("submission_answers")
      .select("submission_id")
      .eq("id", submissionAnswerId)
      .maybeSingle();
    if (answer.error || !answer.data) {
      return;
    }

    const remaining = await deps.supabase
      .from("submission_answers")
      .select("id", { count: "exact", head: true })
      .eq("submission_id", answer.data.submission_id)
      .not("status", "in", "(graded,blank,input_unreadable,system_failure)");
    if (remaining.error || (remaining.count ?? 0) > 0) {
      return;
    }

    const submission = await deps.supabase
      .from("submissions")
      .select("student_id, assignment_delivery_id")
      .eq("id", answer.data.submission_id)
      .maybeSingle();
    if (submission.error || !submission.data) {
      return;
    }

    const student = await deps.supabase
      .from("students")
      .select("auth_user_id")
      .eq("id", submission.data.student_id)
      .maybeSingle();
    if (student.error || !student.data?.auth_user_id) {
      return;
    }

    await notifyRecipient(deps.supabase, deps.pushSender ?? createFakePushSender(), {
      user_id: student.data.auth_user_id,
      user_type: "student",
      type: "assignment_feedback_ready",
      title: "Assignment feedback ready",
      entity_type: "assignment_delivery",
      entity_id: submission.data.assignment_delivery_id,
      metadata: {
        type: "assignment_feedback_ready",
        target_table: "assignment_deliveries",
        target_id: submission.data.assignment_delivery_id,
      },
    });
  } catch (error) {
    console.error(
      JSON.stringify({
        level: "warn",
        at: "live-grading-worker",
        note: "notification insert failed (best-effort)",
        type: "assignment_feedback_ready",
        error: error instanceof Error ? error.name : "UnknownError",
      }),
    );
  }
}

export function isFailure(
  result: LiveGradingWorkerResult,
): result is LiveGradingWorkerFailure {
  return result.kind === "failure";
}

export function shouldAck(result: LiveGradingWorkerResult): boolean {
  return result.kind === "success" || (isFailure(result) && !result.retryable);
}

export function shouldDeadLetter(
  result: LiveGradingWorkerResult,
  readCt: number,
  maxReadCt: number,
): boolean {
  return isFailure(result) && result.retryable && readCt >= maxReadCt;
}
