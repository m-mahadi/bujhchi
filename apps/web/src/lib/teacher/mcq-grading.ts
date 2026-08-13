import { parseMcqGradeRequest, parseMcqKeyRequest } from "@bujhchi/contracts";
import { grading } from "@bujhchi/domain";

import { errorResponse, getClientIp, jsonResponse, readJson, requestContext } from "../api/http";
import { checkRateLimit } from "../api/rate-limit";
import { requireBearerTeacherSession } from "../api/require-bearer-session";
import { createServiceSupabaseClient } from "../api/supabase";

async function context(request: Request) {
  const { requestId } = requestContext(request); const rate = checkRateLimit("mcq-grading", getClientIp(request), 120, 60_000);
  if (!rate.allowed) return { response: errorResponse("RATE_LIMIT_EXCEEDED", "Too many MCQ updates.", 429, requestId, rate), requestId, rate };
  const auth = await requireBearerTeacherSession(request);
  if (!auth.ok) return { response: errorResponse(auth.reason === "forbidden" ? "FORBIDDEN" : "UNAUTHORIZED", "Teacher access required.", auth.reason === "forbidden" ? 403 : 401, requestId, rate), requestId, rate };
  return { auth, requestId, rate };
}

export async function handleReplaceMcqKey(request: Request, questionId: string): Promise<Response> {
  const ctx = await context(request); if (ctx.response) return ctx.response; const parsed = parseMcqKeyRequest(await readJson(request));
  if (!parsed.success) return errorResponse("VALIDATION_FAILED", "Invalid MCQ answer key.", 400, ctx.requestId, ctx.rate);
  const result = await createServiceSupabaseClient().rpc("teacher_replace_mcq_answer_key", { p_teacher_id: ctx.auth.teacherId, p_question_id: questionId, p_key: parsed.data.key });
  if (result.error?.code === "P0002") return errorResponse("ASSIGNMENT_NOT_FOUND", "Question not found.", 404, ctx.requestId, ctx.rate);
  if (result.error?.code === "42501") return errorResponse("FORBIDDEN", "Teacher access required.", 403, ctx.requestId, ctx.rate);
  if (result.error) return errorResponse(result.error.code === "22023" || result.error.code === "23505" ? "VALIDATION_FAILED" : "INTERNAL_ERROR", "Answer key could not be saved.", result.error.code === "22023" || result.error.code === "23505" ? 400 : 500, ctx.requestId, ctx.rate);
  return jsonResponse({ key: result.data }, 200, ctx.requestId, ctx.rate);
}

export async function handleGradeMcq(request: Request, answerId: string): Promise<Response> {
  const ctx = await context(request); if (ctx.response) return ctx.response; const parsed = parseMcqGradeRequest(await readJson(request));
  if (!parsed.success) return errorResponse("VALIDATION_FAILED", "Invalid MCQ responses.", 400, ctx.requestId, ctx.rate);
  const db = createServiceSupabaseClient(); const answer = await db.from("submission_answers").select("assignment_question_id").eq("id", answerId).maybeSingle();
  if (!answer.data) return errorResponse("ASSIGNMENT_NOT_FOUND", "Answer not found.", 404, ctx.requestId, ctx.rate);
  const key = await db.from("assignment_question_mcq_keys").select("item_number, correct_choice, points").eq("assignment_question_id", answer.data.assignment_question_id).order("item_number");
  if (key.error || !key.data?.length) return errorResponse("ASSIGNMENT_NOT_FOUND", "MCQ answer key not found.", 404, ctx.requestId, ctx.rate);
  const score = grading.scoreMcq(key.data as Parameters<typeof grading.scoreMcq>[0], parsed.data.responses);
  const result = await db.rpc("teacher_grade_mcq_answer", { p_teacher_id: ctx.auth.teacherId, p_answer_id: answerId, p_responses: parsed.data.responses });
  if (result.error?.code === "P0002") return errorResponse("ASSIGNMENT_NOT_FOUND", "Answer not found.", 404, ctx.requestId, ctx.rate);
  if (result.error?.code === "42501") return errorResponse("FORBIDDEN", "Teacher access required.", 403, ctx.requestId, ctx.rate);
  if (result.error) return errorResponse("INTERNAL_ERROR", "MCQ answer could not be graded.", 500, ctx.requestId, ctx.rate);
  return jsonResponse({ answer: result.data, score }, 200, ctx.requestId, ctx.rate);
}
