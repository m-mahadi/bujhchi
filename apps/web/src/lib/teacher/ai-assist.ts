import { errorResponse, getClientIp, jsonResponse, readJson, requestContext } from "../api/http";
import { checkRateLimit } from "../api/rate-limit";
import { requireBearerTeacherSession } from "../api/require-bearer-session";
import { createServiceSupabaseClient } from "../api/supabase";

async function context(request: Request) {
  const { requestId } = requestContext(request);
  const rate = checkRateLimit("ai-assist", getClientIp(request), 90, 60_000);
  if (!rate.allowed) return { response: errorResponse("RATE_LIMIT_EXCEEDED", "Too many grading updates.", 429, requestId, rate), requestId, rate };
  const auth = await requireBearerTeacherSession(request);
  if (!auth.ok) return { response: errorResponse(auth.reason === "forbidden" ? "FORBIDDEN" : "UNAUTHORIZED", "Teacher access required.", auth.reason === "forbidden" ? 403 : 401, requestId, rate), requestId, rate };
  return { auth, requestId, rate };
}

function failed(ctx: Awaited<ReturnType<typeof context>>, code?: string) {
  return errorResponse(code === "P0002" ? "EVIDENCE_NOT_FOUND" : code === "42501" ? "FORBIDDEN" : "INTERNAL_ERROR", code === "P0002" ? "Suggestion or group not found." : "AI-assist update failed.", code === "P0002" ? 404 : code === "42501" ? 403 : 500, ctx.requestId, ctx.rate);
}

export async function confirmSuggestion(request: Request, answerId: string) {
  const ctx = await context(request); if (ctx.response) return ctx.response;
  const service = createServiceSupabaseClient();
  const result = await service.rpc("teacher_confirm_answer_suggestion", { p_teacher_id: ctx.auth.teacherId, p_answer_id: answerId });
  if (result.error) return failed(ctx, result.error.code);
  const marks = await service.from("submission_answer_rubric_marks").select("rubric_item_id").eq("submission_answer_id", answerId);
  if (marks.error) return failed(ctx, marks.error.code);
  return jsonResponse({ answer: result.data, applied_rubric_item_ids: marks.data.map((mark) => mark.rubric_item_id) }, 200, ctx.requestId, ctx.rate);
}

export async function renameGroup(request: Request, groupId: string) {
  const ctx = await context(request); if (ctx.response) return ctx.response;
  const body = await readJson(request) as { name?: unknown } | null;
  if (typeof body?.name !== "string" || !body.name.trim() || body.name.trim().length > 120) return errorResponse("VALIDATION_FAILED", "Group name is invalid.", 400, ctx.requestId, ctx.rate);
  const result = await createServiceSupabaseClient().rpc("teacher_rename_answer_group", { p_teacher_id: ctx.auth.teacherId, p_group_id: groupId, p_name: body.name });
  if (result.error) return failed(ctx, result.error.code);
  return jsonResponse({ renamed: true, name: body.name.trim() }, 200, ctx.requestId, ctx.rate);
}

export async function mergeGroups(request: Request, targetGroupId: string) {
  const ctx = await context(request); if (ctx.response) return ctx.response;
  const body = await readJson(request) as { source_group_id?: unknown } | null;
  if (typeof body?.source_group_id !== "string") return errorResponse("VALIDATION_FAILED", "Source group is required.", 400, ctx.requestId, ctx.rate);
  const result = await createServiceSupabaseClient().rpc("teacher_merge_answer_groups", { p_teacher_id: ctx.auth.teacherId, p_target_group_id: targetGroupId, p_source_group_id: body.source_group_id });
  if (result.error) return failed(ctx, result.error.code);
  return jsonResponse({ merged: true }, 200, ctx.requestId, ctx.rate);
}

export async function ungroupAnswer(request: Request, answerId: string) {
  const ctx = await context(request); if (ctx.response) return ctx.response;
  const result = await createServiceSupabaseClient().rpc("teacher_ungroup_answer", { p_teacher_id: ctx.auth.teacherId, p_answer_id: answerId });
  if (result.error) return failed(ctx, result.error.code);
  return jsonResponse({ ungrouped: true }, 200, ctx.requestId, ctx.rate);
}
