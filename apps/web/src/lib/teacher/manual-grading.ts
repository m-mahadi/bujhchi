import { parseRubricItemRequest, parseRubricMarkRequest } from "@bujhchi/contracts";

import { errorResponse, getClientIp, jsonResponse, readJson, requestContext } from "../api/http";
import { checkRateLimit } from "../api/rate-limit";
import { requireBearerTeacherSession } from "../api/require-bearer-session";
import { createServiceSupabaseClient } from "../api/supabase";

const WINDOW_MS = 60_000;

function failure(requestId: string, rate: ReturnType<typeof checkRateLimit>, error: { code?: string } | null) {
  if (error?.code === "P0002") return errorResponse("ASSIGNMENT_NOT_FOUND", "Grading item not found.", 404, requestId, rate);
  if (error?.code === "42501") return errorResponse("FORBIDDEN", "Teacher access required.", 403, requestId, rate);
  return errorResponse("INTERNAL_ERROR", "Grading update failed.", 500, requestId, rate);
}

async function context(request: Request) {
  const { requestId } = requestContext(request);
  const rate = checkRateLimit("manual-grading", getClientIp(request), 180, WINDOW_MS);
  if (!rate.allowed) return { response: errorResponse("RATE_LIMIT_EXCEEDED", "Too many grading updates.", 429, requestId, rate), requestId, rate };
  const auth = await requireBearerTeacherSession(request);
  if (!auth.ok) return { response: errorResponse(auth.reason === "forbidden" ? "FORBIDDEN" : "UNAUTHORIZED", "Teacher access required.", auth.reason === "forbidden" ? 403 : 401, requestId, rate), requestId, rate };
  return { auth, requestId, rate };
}

export async function handleRubricMark(request: Request, answerId: string): Promise<Response> {
  const ctx = await context(request); if (ctx.response) return ctx.response;
  const parsed = parseRubricMarkRequest(await readJson(request));
  if (!parsed.success) return errorResponse("VALIDATION_FAILED", "Invalid grading update.", 400, ctx.requestId, ctx.rate);
  const service = createServiceSupabaseClient();
  if (parsed.data.teacher_comment !== undefined) {
    const result = await service.rpc("teacher_set_answer_comment", {
      p_teacher_id: ctx.auth.teacherId,
      p_answer_id: answerId,
      p_teacher_comment: parsed.data.teacher_comment,
    });
    if (result.error) return failure(ctx.requestId, ctx.rate, result.error);
    return jsonResponse({ answer: result.data }, 200, ctx.requestId, ctx.rate);
  }
  const result = await service.rpc("teacher_set_answer_rubric_marks", {
    p_teacher_id: ctx.auth.teacherId, p_answer_id: answerId,
    p_rubric_item_id: parsed.data.rubric_item_id ?? undefined,
    p_applied: parsed.data.applied ?? undefined,
    p_point_adjustment: parsed.data.point_adjustment ?? undefined,
  });
  if (result.error) return failure(ctx.requestId, ctx.rate, result.error);
  const marks = await service.from("submission_answer_rubric_marks").select("rubric_item_id").eq("submission_answer_id", answerId);
  if (marks.error) return failure(ctx.requestId, ctx.rate, marks.error);
  return jsonResponse({ answer: result.data, applied_rubric_item_ids: marks.data.map((m) => m.rubric_item_id) }, 200, ctx.requestId, ctx.rate);
}

export async function handleCreateRubricItem(request: Request, questionId: string): Promise<Response> {
  const ctx = await context(request); if (ctx.response) return ctx.response;
  const parsed = parseRubricItemRequest(await readJson(request));
  if (!parsed.success) return errorResponse("VALIDATION_FAILED", "Invalid rubric item.", 400, ctx.requestId, ctx.rate);
  const result = await createServiceSupabaseClient().rpc("teacher_add_rubric_item", { p_teacher_id: ctx.auth.teacherId, p_question_id: questionId, ...{ p_label: parsed.data.label, p_points: parsed.data.points } });
  if (result.error) return failure(ctx.requestId, ctx.rate, result.error);
  return jsonResponse(result.data, 201, ctx.requestId, ctx.rate);
}

export async function handleUpdateRubricItem(request: Request, itemId: string): Promise<Response> {
  const ctx = await context(request); if (ctx.response) return ctx.response;
  const parsed = parseRubricItemRequest(await readJson(request));
  if (!parsed.success) return errorResponse("VALIDATION_FAILED", "Invalid rubric item.", 400, ctx.requestId, ctx.rate);
  const result = await createServiceSupabaseClient().rpc("teacher_update_rubric_item", { p_teacher_id: ctx.auth.teacherId, p_item_id: itemId, p_label: parsed.data.label, p_points: parsed.data.points });
  if (result.error) return failure(ctx.requestId, ctx.rate, result.error);
  return jsonResponse(result.data, 200, ctx.requestId, ctx.rate);
}

export async function handleDeleteRubricItem(request: Request, itemId: string): Promise<Response> {
  const ctx = await context(request); if (ctx.response) return ctx.response;
  const result = await createServiceSupabaseClient().rpc("teacher_delete_rubric_item", { p_teacher_id: ctx.auth.teacherId, p_item_id: itemId });
  if (result.error) return failure(ctx.requestId, ctx.rate, result.error);
  return jsonResponse({ deleted: true }, 200, ctx.requestId, ctx.rate);
}
