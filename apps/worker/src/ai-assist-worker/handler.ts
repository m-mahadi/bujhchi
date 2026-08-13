import { ACTIVE_PROMPT_VERSION } from "@bujhchi/grading";
import type { Grader, GradingContext } from "@bujhchi/types";

import type { AnswerImageFetcher } from "../grading-worker/types.js";
import type { ServiceClient } from "../lib/supabase.js";
import { answerSignature, suggestRubricItemIds, type AssistRubricItem } from "./suggest.js";

export type AiAssistDeps = { supabase: ServiceClient; grader: Grader; imageFetcher: AnswerImageFetcher; modelId: string };
export type AiAssistResult = { kind: "success"; outcome: string } | { kind: "failure"; retryable: boolean; code: string };

export async function handleAiAssistJob(deps: AiAssistDeps, message: unknown): Promise<AiAssistResult> {
  const job = message as { job_type?: unknown; answer_upload_id?: unknown } | null;
  if (!job || job.job_type !== "suggest_assignment_answer" || typeof job.answer_upload_id !== "string") return { kind: "failure", retryable: false, code: "MALFORMED_JOB" };
  const loaded = await deps.supabase.rpc("load_ai_assist_grading_context", { p_answer_upload_id: job.answer_upload_id });
  if (loaded.error) return { kind: "failure", retryable: true, code: "LOAD_FAILED" };
  const ctx = loaded.data?.[0];
  if (!ctx?.actionable) return { kind: "success", outcome: "not_actionable" };
  let images: Buffer[];
  try { images = await deps.imageFetcher((ctx.image_paths ?? []) as never); }
  catch { return { kind: "failure", retryable: true, code: "IMAGE_FETCH_FAILED" }; }
  const gradingContext: GradingContext = {
    question_text: ctx.question_text ?? "",
    question_max_marks: ctx.question_max_marks ?? 0,
    mark_scheme_text: ctx.mark_scheme_text ?? "",
    answer_images: images,
    prompt_version: ACTIVE_PROMPT_VERSION,
    model_id: deps.modelId,
  };
  let grade;
  try { grade = await deps.grader(gradingContext); }
  catch { return { kind: "failure", retryable: true, code: "GRADER_UNAVAILABLE" }; }
  const items = (Array.isArray(ctx.rubric_items) ? ctx.rubric_items : []) as unknown as AssistRubricItem[];
  const ids = suggestRubricItemIds(ctx.scoring_method ?? "negative", ctx.question_max_marks ?? 0, grade.marks_awarded, items);
  const completed = await deps.supabase.rpc("complete_ai_assist_grading_suggestion", {
    p_answer_upload_id: job.answer_upload_id,
    p_suggested_rubric_item_ids: ids,
    p_suggested_marks: Math.round(grade.marks_awarded),
    p_teacher_feedback: grade.feedback_teacher ?? "",
    p_answer_signature: answerSignature(images),
    p_prompt_version: ACTIVE_PROMPT_VERSION,
    p_model_id: deps.modelId,
  });
  if (completed.error) return { kind: "failure", retryable: true, code: "COMPLETE_FAILED" };
  return { kind: "success", outcome: completed.data?.[0]?.outcome ?? "suggestion_written" };
}
