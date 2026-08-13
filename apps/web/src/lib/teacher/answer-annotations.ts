import { parseAnswerAnnotationsRequest } from "@bujhchi/contracts";

import { errorResponse, getClientIp, jsonResponse, readJson, requestContext } from "../api/http";
import { checkRateLimit } from "../api/rate-limit";
import { requireBearerTeacherSession } from "../api/require-bearer-session";
import { createServiceSupabaseClient } from "../api/supabase";

export async function handleSetAnswerAnnotations(request: Request, answerId: string): Promise<Response> {
  const { requestId } = requestContext(request);
  const rate = checkRateLimit("answer-annotations", getClientIp(request), 120, 60_000);
  if (!rate.allowed) return errorResponse("RATE_LIMIT_EXCEEDED", "Too many annotation updates.", 429, requestId, rate);
  const auth = await requireBearerTeacherSession(request);
  if (!auth.ok) return errorResponse(auth.reason === "forbidden" ? "FORBIDDEN" : "UNAUTHORIZED", "Teacher access required.", auth.reason === "forbidden" ? 403 : 401, requestId, rate);
  const parsed = parseAnswerAnnotationsRequest(await readJson(request));
  if (!parsed.success) return errorResponse("VALIDATION_FAILED", "Invalid answer annotations.", 400, requestId, rate);
  const result = await createServiceSupabaseClient().rpc("teacher_set_answer_annotations", {
    p_teacher_id: auth.teacherId,
    p_answer_id: answerId,
    p_annotations: parsed.data.annotations,
  });
  if (result.error?.code === "P0002") return errorResponse("ASSIGNMENT_NOT_FOUND", "Answer not found.", 404, requestId, rate);
  if (result.error?.code === "42501") return errorResponse("FORBIDDEN", "Teacher access required.", 403, requestId, rate);
  if (result.error) return errorResponse("INTERNAL_ERROR", "Annotations could not be saved.", 500, requestId, rate);
  return jsonResponse({ annotations: result.data }, 200, requestId, rate);
}
