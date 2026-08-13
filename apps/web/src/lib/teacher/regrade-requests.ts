import { errorResponse, getClientIp, jsonResponse, readJson, requestContext } from "../api/http";
import { checkRateLimit } from "../api/rate-limit";
import { requireBearerStudentSession, requireBearerTeacherSession } from "../api/require-bearer-session";
import { createServiceSupabaseClient } from "../api/supabase";
import { teacherHasActivePlan } from "../assignments/assignment-ownership";

export type TeacherRegradeRequest = {
  id: string; answer_id: string; student_name: string; question_number: string;
  reason: string; status: string; teacher_response: string | null; awarded_marks: number | null;
  max_marks: number; point_adjustment: number; created_at: string;
};

export async function loadTeacherRegradeRequests(deliveryId: string, teacherId: string) {
  const db = createServiceSupabaseClient();
  const delivery = await db.from("assignment_deliveries").select("id, teacher_id, assignment_id").eq("id", deliveryId).maybeSingle();
  if (delivery.error) throw delivery.error;
  if (!delivery.data) return { status: "not_found" as const };
  if (delivery.data.teacher_id !== teacherId || !(await teacherHasActivePlan(teacherId))) return { status: "forbidden" as const };
  const requests = await db.from("answer_regrade_requests").select("id, submission_answer_id, reason, status, teacher_response, created_at").eq("assignment_delivery_id", deliveryId).order("created_at");
  if (requests.error) throw requests.error;
  const answerIds = (requests.data ?? []).map((request) => request.submission_answer_id);
  const answers = answerIds.length ? await db.from("submission_answers").select("id, student_id, assignment_question_id, awarded_marks, max_marks, point_adjustment").in("id", answerIds) : { data: [], error: null };
  if (answers.error) throw answers.error;
  const studentIds = [...new Set((answers.data ?? []).map((answer) => answer.student_id))];
  const questionIds = [...new Set((answers.data ?? []).map((answer) => answer.assignment_question_id))];
  const [students, questions] = await Promise.all([
    studentIds.length ? db.from("students").select("id, full_name").in("id", studentIds) : Promise.resolve({ data: [], error: null }),
    questionIds.length ? db.from("assignment_questions").select("id, question_number").in("id", questionIds) : Promise.resolve({ data: [], error: null }),
  ]);
  if (students.error) throw students.error; if (questions.error) throw questions.error;
  return { status: "ok" as const, data: (requests.data ?? []).map((request) => {
    const answer = (answers.data ?? []).find((item) => item.id === request.submission_answer_id)!;
    return {
      id: request.id, answer_id: request.submission_answer_id,
      student_name: (students.data ?? []).find((student) => student.id === answer.student_id)?.full_name ?? "Unknown student",
      question_number: String((questions.data ?? []).find((question) => question.id === answer.assignment_question_id)?.question_number ?? ""),
      reason: request.reason, status: request.status, teacher_response: request.teacher_response,
      awarded_marks: answer.awarded_marks, max_marks: answer.max_marks, point_adjustment: answer.point_adjustment,
      created_at: request.created_at,
    } satisfies TeacherRegradeRequest;
  }) };
}

export async function openRegradeRequest(request: Request, answerId: string) {
  const { requestId } = requestContext(request); const rate = checkRateLimit("regrade-student", getClientIp(request), 10, 60_000);
  if (!rate.allowed) return errorResponse("RATE_LIMIT_EXCEEDED", "Too many regrade requests.", 429, requestId, rate);
  const auth = await requireBearerStudentSession(request);
  if (!auth.ok) return errorResponse(auth.reason === "forbidden" ? "FORBIDDEN" : "UNAUTHORIZED", "Student access required.", auth.reason === "forbidden" ? 403 : 401, requestId, rate);
  const body = await readJson(request) as { reason?: unknown } | null;
  if (typeof body?.reason !== "string" || !body.reason.trim() || body.reason.trim().length > 2000) return errorResponse("VALIDATION_FAILED", "Explain what should be reviewed.", 400, requestId, rate);
  const result = await auth.supabase.rpc("student_open_answer_regrade_request", { p_answer_id: answerId, p_reason: body.reason });
  if (result.error?.code === "P5401") return errorResponse("REGRADING_ALREADY_REQUESTED", "A regrade request is already active.", 409, requestId, rate);
  if (result.error?.code === "P0002") return errorResponse("EVIDENCE_NOT_FOUND", "Released answer not found.", 404, requestId, rate);
  if (result.error) return errorResponse("INTERNAL_ERROR", "Regrade request could not be opened.", 500, requestId, rate);
  try {
    const service = createServiceSupabaseClient();
    const answer = await service.from("submission_answers").select("submission_id").eq("id", answerId).maybeSingle();
    const submission = answer.data
      ? await service.from("submissions").select("assignment_delivery_id").eq("id", answer.data.submission_id).maybeSingle()
      : null;
    const delivery = submission?.data
      ? await service.from("assignment_deliveries").select("id, teacher_id").eq("id", submission.data.assignment_delivery_id).maybeSingle()
      : null;
    const teacher = delivery?.data
      ? await service.from("teachers").select("auth_user_id").eq("id", delivery.data.teacher_id).maybeSingle()
      : null;
    if (teacher?.data?.auth_user_id && delivery?.data?.id) {
      const notification = await service.from("notifications").insert({
        user_id: teacher.data.auth_user_id,
        user_type: "teacher",
        type: "regrade_requested",
        title: "Regrade requested",
        body: "A student asked you to take another look at an answer.",
        entity_type: "assignment_delivery",
        entity_id: delivery.data.id,
      });
      if (notification.error) throw notification.error;
    }
  } catch (error) {
    console.error("Could not create regrade-requested notification", error);
  }
  return jsonResponse(result.data, 201, requestId, rate);
}

export async function updateRegradeRequest(request: Request, requestIdParam: string) {
  const { requestId } = requestContext(request); const rate = checkRateLimit("regrade-teacher", getClientIp(request), 60, 60_000);
  const auth = await requireBearerTeacherSession(request);
  if (!auth.ok) return errorResponse(auth.reason === "forbidden" ? "FORBIDDEN" : "UNAUTHORIZED", "Teacher access required.", auth.reason === "forbidden" ? 403 : 401, requestId, rate);
  const body = await readJson(request) as { action?: unknown; response?: unknown; point_adjustment?: unknown } | null;
  if (body?.action !== "respond" && body?.action !== "close") return errorResponse("VALIDATION_FAILED", "Invalid regrade action.", 400, requestId, rate);
  if (body.action === "respond" && (typeof body.response !== "string" || !body.response.trim())) return errorResponse("VALIDATION_FAILED", "A response is required.", 400, requestId, rate);
  if (body.point_adjustment !== undefined && (!Number.isInteger(body.point_adjustment) || Math.abs(Number(body.point_adjustment)) > 1000)) return errorResponse("VALIDATION_FAILED", "Point adjustment is invalid.", 400, requestId, rate);
  const result = await createServiceSupabaseClient().rpc("teacher_update_answer_regrade_request", {
    p_teacher_id: auth.teacherId, p_request_id: requestIdParam, p_action: body.action,
    p_teacher_response: typeof body.response === "string" ? body.response : undefined,
    p_point_adjustment: typeof body.point_adjustment === "number" ? body.point_adjustment : undefined,
  });
  if (result.error?.code === "P0002") return errorResponse("EVIDENCE_NOT_FOUND", "Regrade request not found.", 404, requestId, rate);
  if (result.error?.code === "42501") return errorResponse("FORBIDDEN", "Teacher access required.", 403, requestId, rate);
  if (result.error) return errorResponse("INTERNAL_ERROR", "Regrade request could not be updated.", 500, requestId, rate);
  if (result.data.status === "resolved") {
    try {
      const service = createServiceSupabaseClient();
      const student = await service.from("students").select("auth_user_id").eq("id", result.data.student_id).maybeSingle();
      if (student.data?.auth_user_id) {
        const notification = await service.from("notifications").insert({
          user_id: student.data.auth_user_id,
          user_type: "student",
          type: "regrade_resolved",
          title: "Regrade reviewed",
          body: "Your teacher reviewed your regrade request. Open the assignment to see the outcome.",
          entity_type: "assignment_delivery",
          entity_id: result.data.assignment_delivery_id,
        });
        if (notification.error) throw notification.error;
      }
    } catch (error) {
      console.error("Could not create regrade-resolved notification", error);
    }
  }
  return jsonResponse(result.data, 200, requestId, rate);
}

export async function listRegradeRequestsEndpoint(request: Request, deliveryId: string) {
  const { requestId } = requestContext(request); const rate = checkRateLimit("regrade-teacher-list", getClientIp(request), 60, 60_000);
  const auth = await requireBearerTeacherSession(request);
  if (!auth.ok) return errorResponse(auth.reason === "forbidden" ? "FORBIDDEN" : "UNAUTHORIZED", "Teacher access required.", auth.reason === "forbidden" ? 403 : 401, requestId, rate);
  const result = await loadTeacherRegradeRequests(deliveryId, auth.teacherId);
  if (result.status === "not_found") return errorResponse("DELIVERY_NOT_FOUND", "Delivery not found.", 404, requestId, rate);
  if (result.status === "forbidden") return errorResponse("FORBIDDEN", "Teacher access required.", 403, requestId, rate);
  return jsonResponse({ requests: result.data }, 200, requestId, rate);
}
