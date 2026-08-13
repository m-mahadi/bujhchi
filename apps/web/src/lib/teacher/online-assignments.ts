import { parseOnlineAnswerRequest, parseOnlineAssignmentRequest } from "@bujhchi/contracts";

import { errorResponse, getClientIp, jsonResponse, readJson, requestContext } from "../api/http";
import { checkRateLimit } from "../api/rate-limit";
import { requireBearerStudentSession, requireBearerTeacherSession } from "../api/require-bearer-session";
import { createServiceSupabaseClient } from "../api/supabase";

export async function handleCreateOnlineAssignment(request: Request): Promise<Response> {
  const { requestId } = requestContext(request); const rate = checkRateLimit("online-assignment-create", getClientIp(request), 20, 60_000);
  const auth = await requireBearerTeacherSession(request); if (!auth.ok) return errorResponse(auth.reason === "forbidden" ? "FORBIDDEN" : "UNAUTHORIZED", "Teacher access required.", auth.reason === "forbidden" ? 403 : 401, requestId, rate);
  const parsed = parseOnlineAssignmentRequest(await readJson(request)); if (!parsed.success) return errorResponse("VALIDATION_FAILED", "Invalid online assignment.", 400, requestId, rate);
  const result = await createServiceSupabaseClient().rpc("teacher_create_online_assignment", { p_teacher_id: auth.teacherId, p_title: parsed.data.title, p_subject: parsed.data.subject, p_questions: parsed.data.questions });
  if (result.error?.code === "42501") return errorResponse("FORBIDDEN", "An active teacher plan is required.", 403, requestId, rate);
  if (result.error) return errorResponse(result.error.code === "22023" ? "VALIDATION_FAILED" : "INTERNAL_ERROR", "Online assignment could not be created.", result.error.code === "22023" ? 400 : 500, requestId, rate);
  return jsonResponse({ assignment_id: result.data }, 201, requestId, rate);
}

export async function handleSubmitOnlineAnswer(request: Request, answerId: string): Promise<Response> {
  const { requestId } = requestContext(request); const rate = checkRateLimit("online-answer-submit", getClientIp(request), 60, 60_000);
  const auth = await requireBearerStudentSession(request); if (!auth.ok) return errorResponse(auth.reason === "forbidden" ? "FORBIDDEN" : "UNAUTHORIZED", "Student access required.", auth.reason === "forbidden" ? 403 : 401, requestId, rate);
  const parsed = parseOnlineAnswerRequest(await readJson(request)); if (!parsed.success) return errorResponse("VALIDATION_FAILED", "Invalid online response.", 400, requestId, rate);
  const result = await auth.supabase.rpc("student_submit_online_answer", { p_answer_id: answerId, p_response: parsed.data });
  if (result.error?.code === "P0002") return errorResponse("EVIDENCE_NOT_FOUND", "Open online answer not found.", 404, requestId, rate);
  if (result.error?.code === "42501") return errorResponse("FORBIDDEN", "Student access required.", 403, requestId, rate);
  if (result.error) return errorResponse(result.error.code === "22023" ? "VALIDATION_FAILED" : "INTERNAL_ERROR", "Online response could not be saved.", result.error.code === "22023" ? 400 : 500, requestId, rate);
  return jsonResponse({ answer: result.data }, 200, requestId, rate);
}
