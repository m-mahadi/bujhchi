import type {
  RevokeShareResult,
  SelfPracticeQuestionResult,
  SelfPracticeResultsResponse,
  ShareResult,
} from "@bujhchi/contracts";
import { parseShareSessionRequest } from "@bujhchi/contracts";

import type { ApiErrorCode } from "../api/errors";
import { errorResponse, getClientIp, jsonResponse, readJson, requestContext } from "../api/http";
import {
  requireBearerStudentSession,
  requireBearerTeacherSession,
} from "../api/require-bearer-session";
import type { RateLimitResult } from "../api/rate-limit";
import { checkRateLimit } from "../api/rate-limit";
import { createServiceSupabaseClient } from "../api/supabase";

const SHARE_LIMIT = 60;
const RESULTS_LIMIT = 120;
const RATE_WINDOW_MS = 60_000;
type ServiceClient = ReturnType<typeof createServiceSupabaseClient>;

function rateLimitedResponse(requestId: string, rateLimit: RateLimitResult): Response {
  return errorResponse(
    "RATE_LIMIT_EXCEEDED",
    "Too many self-practice requests. Please try again shortly.",
    429,
    requestId,
    rateLimit,
    undefined,
    { "Retry-After": String(rateLimit.retryAfterSeconds ?? 1) },
  );
}

function studentUnauthorized(
  reason: "unauthorized" | "forbidden",
  requestId: string,
  rateLimit: RateLimitResult,
): Response {
  return errorResponse(
    reason === "forbidden" ? "FORBIDDEN" : "UNAUTHORIZED",
    reason === "forbidden"
      ? "Only students can share self-practice results."
      : "Authentication is required.",
    reason === "forbidden" ? 403 : 401,
    requestId,
    rateLimit,
  );
}

// ---------------------------------------------------------------------------
// POST /api/v1/self-practice/sessions/:id/share
// ---------------------------------------------------------------------------

function mapShareRpcError(message: string): { code: ApiErrorCode; message: string; status: number } {
  if (/TEACHER_NOT_CONNECTED/i.test(message)) {
    return {
      code: "SELF_PRACTICE_TEACHER_NOT_CONNECTED",
      message: "You can only share with a teacher whose batch you are enrolled in.",
      status: 403,
    };
  }
  if (/session not found|not authorized/i.test(message)) {
    return { code: "FORBIDDEN", message: "You cannot share this session.", status: 403 };
  }
  return { code: "INTERNAL_ERROR", message: "An unexpected error occurred.", status: 500 };
}

export async function handleShareSession(request: Request, sessionId: string): Promise<Response> {
  const context = requestContext(request);
  const rateLimit = checkRateLimit("self-practice:share", getClientIp(request), SHARE_LIMIT, RATE_WINDOW_MS);
  try {
    return await handleShareSessionRequest(request, sessionId, context.requestId, rateLimit);
  } catch {
    return errorResponse("INTERNAL_ERROR", "An unexpected error occurred.", 500, context.requestId, rateLimit);
  }
}

async function handleShareSessionRequest(
  request: Request,
  sessionId: string,
  requestId: string,
  rateLimit: RateLimitResult,
): Promise<Response> {
  if (!rateLimit.allowed) return rateLimitedResponse(requestId, rateLimit);

  const auth = await requireBearerStudentSession(request);
  if (!auth.ok) return studentUnauthorized(auth.reason, requestId, rateLimit);

  const rawBody = await readJson(request);
  const parsed = parseShareSessionRequest(rawBody);
  if (!parsed.success) {
    return errorResponse("VALIDATION_FAILED", "Share request is invalid.", 400, requestId, rateLimit, parsed.details);
  }

  const rpc = await auth.supabase.rpc("share_self_practice_session", {
    p_session_id: sessionId,
    p_teacher_id: parsed.data.teacher_id,
  });

  if (rpc.error) {
    const mapped = mapShareRpcError(rpc.error.message);
    return errorResponse(mapped.code, mapped.message, mapped.status, requestId, rateLimit);
  }

  const row = rpc.data?.[0];
  if (!row?.result_share_id) {
    return errorResponse("INTERNAL_ERROR", "An unexpected error occurred.", 500, requestId, rateLimit);
  }

  await notifyPracticeShared(parsed.data.teacher_id, sessionId);

  const responseBody: ShareResult = { result_share_id: row.result_share_id, is_active: true };
  return jsonResponse(responseBody, 201, requestId, rateLimit);
}

async function notifyPracticeShared(teacherId: string, sessionId: string): Promise<void> {
  try {
    const service = createServiceSupabaseClient();
    const teacher = await service
      .from("teachers")
      .select("auth_user_id")
      .eq("id", teacherId)
      .maybeSingle();
    if (teacher.error || !teacher.data?.auth_user_id) {
      return;
    }

    await insertNotificationOnce(service, {
      user_id: teacher.data.auth_user_id,
      user_type: "teacher",
      type: "practice_shared",
      title: "Practice results shared",
      body: "A student shared a practice session with you.",
      entity_type: "self_practice_session",
      entity_id: sessionId,
      metadata: {
        type: "practice_shared",
        target_table: "self_practice_sessions",
        target_id: sessionId,
      },
    });
  } catch (error) {
    console.error(
      JSON.stringify({
        level: "warn",
        at: "self-practice-sharing",
        note: "notification insert failed (best-effort)",
        type: "practice_shared",
        error: error instanceof Error ? error.name : "UnknownError",
      }),
    );
  }
}

async function insertNotificationOnce(
  service: ServiceClient,
  notification: {
    user_id: string;
    user_type: "teacher";
    type: string;
    title: string;
    body: string;
    entity_type: string;
    entity_id: string;
    metadata: {
      type: string;
      target_table: string;
      target_id: string;
    };
  },
): Promise<void> {
  const existing = await service
    .from("notifications")
    .select("id")
    .eq("user_id", notification.user_id)
    .eq("type", notification.type)
    .eq("entity_id", notification.entity_id)
    .limit(1)
    .maybeSingle();
  if (existing.error) {
    throw existing.error;
  }
  if (existing.data) {
    return;
  }

  const inserted = await service.from("notifications").insert(notification);
  if (inserted.error) {
    throw inserted.error;
  }
}

// ---------------------------------------------------------------------------
// DELETE /api/v1/self-practice/sessions/:id/shares/:teacher_id
// ---------------------------------------------------------------------------

function mapRevokeRpcError(message: string): { code: ApiErrorCode; message: string; status: number } {
  if (/SHARE_NOT_FOUND/i.test(message)) {
    return { code: "SELF_PRACTICE_SHARE_NOT_FOUND", message: "No active share to revoke.", status: 404 };
  }
  if (/not authorized/i.test(message)) {
    return { code: "FORBIDDEN", message: "You cannot revoke this share.", status: 403 };
  }
  return { code: "INTERNAL_ERROR", message: "An unexpected error occurred.", status: 500 };
}

export async function handleRevokeShare(
  request: Request,
  sessionId: string,
  teacherId: string,
): Promise<Response> {
  const context = requestContext(request);
  const rateLimit = checkRateLimit("self-practice:revoke", getClientIp(request), SHARE_LIMIT, RATE_WINDOW_MS);
  try {
    return await handleRevokeShareRequest(request, sessionId, teacherId, context.requestId, rateLimit);
  } catch {
    return errorResponse("INTERNAL_ERROR", "An unexpected error occurred.", 500, context.requestId, rateLimit);
  }
}

async function handleRevokeShareRequest(
  request: Request,
  sessionId: string,
  teacherId: string,
  requestId: string,
  rateLimit: RateLimitResult,
): Promise<Response> {
  if (!rateLimit.allowed) return rateLimitedResponse(requestId, rateLimit);

  const auth = await requireBearerStudentSession(request);
  if (!auth.ok) return studentUnauthorized(auth.reason, requestId, rateLimit);

  const rpc = await auth.supabase.rpc("revoke_self_practice_session_share", {
    p_session_id: sessionId,
    p_teacher_id: teacherId,
  });

  if (rpc.error) {
    const mapped = mapRevokeRpcError(rpc.error.message);
    return errorResponse(mapped.code, mapped.message, mapped.status, requestId, rateLimit);
  }

  const row = rpc.data?.[0];
  if (!row?.result_share_id) {
    return errorResponse("INTERNAL_ERROR", "An unexpected error occurred.", 500, requestId, rateLimit);
  }

  const responseBody: RevokeShareResult = {
    result_share_id: row.result_share_id,
    is_active: false,
    revoked_at: row.revoked_at,
  };
  return jsonResponse(responseBody, 200, requestId, rateLimit);
}

// ---------------------------------------------------------------------------
// GET /api/v1/self-practice/sessions/:id/shared-results  (teacher)
//   RLS gates the reads: a teacher sees rows only while an active share exists,
//   and never the mark scheme (service-only grading snapshot).
// ---------------------------------------------------------------------------

export async function handleSharedResults(request: Request, sessionId: string): Promise<Response> {
  const context = requestContext(request);
  const rateLimit = checkRateLimit("self-practice:shared-results", getClientIp(request), RESULTS_LIMIT, RATE_WINDOW_MS);
  try {
    return await handleSharedResultsRequest(request, sessionId, context.requestId, rateLimit);
  } catch {
    return errorResponse("INTERNAL_ERROR", "An unexpected error occurred.", 500, context.requestId, rateLimit);
  }
}

async function handleSharedResultsRequest(
  request: Request,
  sessionId: string,
  requestId: string,
  rateLimit: RateLimitResult,
): Promise<Response> {
  if (!rateLimit.allowed) return rateLimitedResponse(requestId, rateLimit);

  const auth = await requireBearerTeacherSession(request, ["teacher"]);
  if (!auth.ok) {
    return errorResponse(
      auth.reason === "forbidden" ? "FORBIDDEN" : "UNAUTHORIZED",
      auth.reason === "forbidden"
        ? "Only teachers can read shared self-practice results."
        : "Authentication is required.",
      auth.reason === "forbidden" ? 403 : 401,
      requestId,
      rateLimit,
    );
  }

  // RLS returns answer rows only when an active share points at this teacher.
  const answers = await auth.supabase
    .from("self_practice_answers")
    .select("question_number, status, awarded_marks, max_marks")
    .eq("self_practice_session_id", sessionId);
  if (answers.error) {
    return errorResponse("INTERNAL_ERROR", "An unexpected error occurred.", 500, requestId, rateLimit);
  }

  const grades = await auth.supabase
    .from("self_practice_grade_results")
    .select("question_number, student_feedback, tags, subpart_breakdown, results_released_at")
    .eq("self_practice_session_id", sessionId);
  if (grades.error) {
    return errorResponse("INTERNAL_ERROR", "An unexpected error occurred.", 500, requestId, rateLimit);
  }

  const normalizeSubparts = (raw: unknown): SelfPracticeQuestionResult["subpart_breakdown"] => {
    if (!Array.isArray(raw)) return [];
    return raw.flatMap((entry) => {
      if (!entry || typeof entry !== "object") return [];
      const e = entry as Record<string, unknown>;
      return [
        {
          label: typeof e.label === "string" ? e.label : "",
          awarded_marks: typeof e.marks_awarded === "number" ? e.marks_awarded : 0,
          max_marks: typeof e.max_marks === "number" ? e.max_marks : 0,
          comment: typeof e.comment === "string" ? e.comment : "",
        },
      ];
    });
  };
  const gradeByQuestion = new Map<
    string,
    {
      student_feedback: string;
      tags: string[];
      subpart_breakdown: SelfPracticeQuestionResult["subpart_breakdown"];
      results_released_at: string | null;
    }
  >();
  for (const g of grades.data ?? []) {
    gradeByQuestion.set(g.question_number, {
      student_feedback: g.student_feedback,
      tags: Array.isArray(g.tags) ? (g.tags as string[]) : [],
      subpart_breakdown: normalizeSubparts(g.subpart_breakdown),
      results_released_at: g.results_released_at,
    });
  }

  const results: SelfPracticeQuestionResult[] = (answers.data ?? [])
    .map((a) => {
      const grade = gradeByQuestion.get(a.question_number);
      return {
        question_number: a.question_number,
        status: a.status as SelfPracticeQuestionResult["status"],
        awarded_marks: a.awarded_marks,
        max_marks: a.max_marks,
        student_feedback: grade?.student_feedback ?? null,
        subpart_breakdown: grade?.subpart_breakdown ?? [],
        tags: grade?.tags ?? [],
        results_released_at: grade?.results_released_at ?? null,
      };
    })
    .sort((x, y) => x.question_number.localeCompare(y.question_number, undefined, { numeric: true }));

  const responseBody: SelfPracticeResultsResponse = { session_id: sessionId, results };
  return jsonResponse(responseBody, 200, requestId, rateLimit);
}
