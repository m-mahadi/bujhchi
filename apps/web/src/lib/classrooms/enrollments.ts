import type {
  EnrollmentActionResponse,
  JoinBatchRequest,
  JoinBatchResponse,
} from "@bujhchi/contracts";
import { parseJoinBatchRequest } from "@bujhchi/contracts";

import { errorResponse, getClientIp, jsonResponse, readJson, requestContext } from "../api/http";
import { requireBearerStudentSession, requireBearerTeacherSession } from "../api/require-bearer-session";
import type { RateLimitResult } from "../api/rate-limit";
import { checkRateLimit } from "../api/rate-limit";
import { createServiceSupabaseClient } from "../api/supabase";
import { callStudentJoinBatchByCode } from "./join-batch-rpc";
import { callTeacherRespondToEnrollment } from "./respond-enrollment-rpc";

type ServiceClient = ReturnType<typeof createServiceSupabaseClient>;

const JOIN_LIMIT = 5;
const RESPOND_LIMIT = 60;
const RATE_WINDOW_MS = 60_000;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function handleJoinBatch(request: Request): Promise<Response> {
  const context = requestContext(request);
  const rateLimit = checkRateLimit("enrollments:join", getClientIp(request), JOIN_LIMIT, RATE_WINDOW_MS);

  try {
    return await handleJoinBatchRequest(request, context.requestId, rateLimit);
  } catch {
    return errorResponse(
      "INTERNAL_ERROR",
      "An unexpected error occurred.",
      500,
      context.requestId,
      rateLimit,
    );
  }
}

export async function handleAcceptEnrollment(
  request: Request,
  enrollmentId: string,
): Promise<Response> {
  const context = requestContext(request);
  const rateLimit = checkRateLimit(
    "enrollments:accept",
    getClientIp(request),
    RESPOND_LIMIT,
    RATE_WINDOW_MS,
  );

  try {
    return await handleEnrollmentActionRequest(
      request,
      enrollmentId,
      "accept",
      context.requestId,
      rateLimit,
    );
  } catch {
    return errorResponse(
      "INTERNAL_ERROR",
      "An unexpected error occurred.",
      500,
      context.requestId,
      rateLimit,
    );
  }
}

export async function handleRejectEnrollment(
  request: Request,
  enrollmentId: string,
): Promise<Response> {
  const context = requestContext(request);
  const rateLimit = checkRateLimit(
    "enrollments:reject",
    getClientIp(request),
    RESPOND_LIMIT,
    RATE_WINDOW_MS,
  );

  try {
    return await handleEnrollmentActionRequest(
      request,
      enrollmentId,
      "reject",
      context.requestId,
      rateLimit,
    );
  } catch {
    return errorResponse(
      "INTERNAL_ERROR",
      "An unexpected error occurred.",
      500,
      context.requestId,
      rateLimit,
    );
  }
}

async function handleJoinBatchRequest(
  request: Request,
  requestId: string,
  rateLimit: RateLimitResult,
): Promise<Response> {
  if (!rateLimit.allowed) {
    return errorResponse(
      "RATE_LIMIT_EXCEEDED",
      "Too many join attempts. Please try again shortly.",
      429,
      requestId,
      rateLimit,
      undefined,
      { "Retry-After": String(rateLimit.retryAfterSeconds ?? 1) },
    );
  }

  const auth = await requireBearerStudentSession(request);
  if (!auth.ok) {
    return errorResponse(
      auth.reason === "forbidden" ? "FORBIDDEN" : "UNAUTHORIZED",
      auth.reason === "forbidden"
        ? "Only students can join a batch with a code."
        : "Authentication is required.",
      auth.reason === "forbidden" ? 403 : 401,
      requestId,
      rateLimit,
    );
  }

  const rawBody = await readJson(request);
  const parsed = parseJoinBatchRequest(rawBody);
  if (!parsed.success) {
    return errorResponse(
      "VALIDATION_FAILED",
      "Join request is invalid.",
      400,
      requestId,
      rateLimit,
      parsed.details,
    );
  }

  return executeJoin(auth.supabase, parsed.data, requestId, rateLimit);
}

async function executeJoin(
  client: Parameters<typeof callStudentJoinBatchByCode>[0],
  input: JoinBatchRequest,
  requestId: string,
  rateLimit: RateLimitResult,
): Promise<Response> {
  const rpc = await callStudentJoinBatchByCode(client, input.join_code);

  if (rpc.error) {
    const mapped = mapJoinRpcError(rpc.error.message);
    return errorResponse(mapped.code, mapped.message, mapped.status, requestId, rateLimit);
  }

  const row = rpc.data?.[0];
  if (!row?.outcome) {
    return errorResponse(
      "INTERNAL_ERROR",
      "An unexpected error occurred.",
      500,
      requestId,
      rateLimit,
    );
  }

  if (row.outcome === "invalid_code") {
    return errorResponse(
      "JOIN_CODE_INVALID",
      "That join code did not match an active batch.",
      404,
      requestId,
      rateLimit,
    );
  }

  if (row.outcome === "already_active") {
    return errorResponse(
      "ALREADY_ENROLLED",
      "You are already enrolled in this batch.",
      409,
      requestId,
      rateLimit,
    );
  }

  if (row.outcome === "removed") {
    return errorResponse(
      "ENROLLMENT_REMOVED",
      "You cannot rejoin this batch after removal.",
      409,
      requestId,
      rateLimit,
    );
  }

  if (!row.enrollment_id || !row.batch_name || !row.teacher_name || row.status !== "requested") {
    return errorResponse(
      "INTERNAL_ERROR",
      "An unexpected error occurred.",
      500,
      requestId,
      rateLimit,
    );
  }

  const body: JoinBatchResponse = {
    enrollment_id: row.enrollment_id,
    batch_name: row.batch_name,
    teacher_name: row.teacher_name,
    status: "requested",
  };

  await notifyEnrollmentJoinRequested(row.enrollment_id, row.batch_name);

  return jsonResponse(body, 200, requestId, rateLimit);
}

async function handleEnrollmentActionRequest(
  request: Request,
  enrollmentId: string,
  action: "accept" | "reject",
  requestId: string,
  rateLimit: RateLimitResult,
): Promise<Response> {
  if (!rateLimit.allowed) {
    return errorResponse(
      "RATE_LIMIT_EXCEEDED",
      "Too many enrollment requests. Please try again shortly.",
      429,
      requestId,
      rateLimit,
      undefined,
      { "Retry-After": String(rateLimit.retryAfterSeconds ?? 1) },
    );
  }

  if (!UUID_PATTERN.test(enrollmentId)) {
    return errorResponse(
      "VALIDATION_FAILED",
      "Enrollment id is invalid.",
      400,
      requestId,
      rateLimit,
      [{ field: "id", code: "invalid_string", message: "Must be a valid UUID." }],
    );
  }

  const auth = await requireBearerTeacherSession(request);
  if (!auth.ok) {
    return errorResponse(
      auth.reason === "forbidden" ? "FORBIDDEN" : "UNAUTHORIZED",
      auth.reason === "forbidden"
        ? "Only teachers with an active plan can manage enrollments."
        : "Authentication is required.",
      auth.reason === "forbidden" ? 403 : 401,
      requestId,
      rateLimit,
    );
  }

  const rpc = await callTeacherRespondToEnrollment(auth.supabase, enrollmentId, action);

  if (rpc.error) {
    const mapped = mapRespondRpcError(rpc.error.message);
    return errorResponse(mapped.code, mapped.message, mapped.status, requestId, rateLimit);
  }

  const row = rpc.data?.[0];
  if (!row?.enrollment_id || !row.student_name || !row.status) {
    return errorResponse(
      "INTERNAL_ERROR",
      "An unexpected error occurred.",
      500,
      requestId,
      rateLimit,
    );
  }

  if (row.status !== "active" && row.status !== "rejected") {
    return errorResponse(
      "INTERNAL_ERROR",
      "An unexpected error occurred.",
      500,
      requestId,
      rateLimit,
    );
  }

  const body: EnrollmentActionResponse = {
    enrollment_id: row.enrollment_id,
    status: row.status,
    student_name: row.student_name,
  };

  if (action === "accept" && row.status === "active") {
    await notifyEnrollmentAccepted(row.enrollment_id);
  }

  return jsonResponse(body, 200, requestId, rateLimit);
}

async function notifyEnrollmentJoinRequested(
  enrollmentId: string,
  fallbackBatchName: string,
): Promise<void> {
  try {
    const service = createServiceSupabaseClient();
    const batch = await loadBatchForEnrollment(service, enrollmentId);
    if (!batch) {
      return;
    }

    const teacher = await service
      .from("teachers")
      .select("auth_user_id")
      .eq("id", batch.teacher_id)
      .maybeSingle();
    if (teacher.error || !teacher.data?.auth_user_id) {
      return;
    }

    await insertNotificationOnce(service, {
      user_id: teacher.data.auth_user_id,
      user_type: "teacher",
      type: "enrollment_join_requested",
      title: "New join request",
      body: `A student asked to join ${batch.name ?? fallbackBatchName}.`,
      // Deduped per enrollment (not per batch): each new student's request must
      // notify the teacher, while a retried join for the same enrollment stays
      // a single row.
      entity_type: "enrollment",
      entity_id: enrollmentId,
      metadata: {
        type: "enrollment_join_requested",
        target_table: "enrollments",
        target_id: enrollmentId,
      },
    });
  } catch (error) {
    logNotificationWarning("enrollment_join_requested", error);
  }
}

async function notifyEnrollmentAccepted(enrollmentId: string): Promise<void> {
  try {
    const service = createServiceSupabaseClient();
    const enrollment = await service
      .from("enrollments")
      .select("batch_id, student_id")
      .eq("id", enrollmentId)
      .maybeSingle();
    if (enrollment.error || !enrollment.data) {
      return;
    }

    const [batch, student] = await Promise.all([
      service.from("batches").select("id, name").eq("id", enrollment.data.batch_id).maybeSingle(),
      service
        .from("students")
        .select("auth_user_id")
        .eq("id", enrollment.data.student_id)
        .maybeSingle(),
    ]);
    if (batch.error || student.error || !batch.data || !student.data?.auth_user_id) {
      return;
    }

    await insertNotificationOnce(service, {
      user_id: student.data.auth_user_id,
      user_type: "student",
      type: "enrollment_accepted",
      title: "You're in",
      body: `Your request to join ${batch.data.name} was accepted.`,
      entity_type: "batch",
      entity_id: batch.data.id,
      metadata: {
        type: "enrollment_accepted",
        target_table: "batches",
        target_id: batch.data.id,
      },
    });
  } catch (error) {
    logNotificationWarning("enrollment_accepted", error);
  }
}

async function loadBatchForEnrollment(
  service: ServiceClient,
  enrollmentId: string,
): Promise<{ id: string; name: string; teacher_id: string } | null> {
  const enrollment = await service
    .from("enrollments")
    .select("batch_id")
    .eq("id", enrollmentId)
    .maybeSingle();
  if (enrollment.error || !enrollment.data) {
    return null;
  }

  const batch = await service
    .from("batches")
    .select("id, name, teacher_id")
    .eq("id", enrollment.data.batch_id)
    .maybeSingle();
  if (batch.error || !batch.data) {
    return null;
  }
  return batch.data;
}

async function insertNotificationOnce(
  service: ServiceClient,
  notification: {
    user_id: string;
    user_type: "teacher" | "student";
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

function logNotificationWarning(type: string, error: unknown): void {
  console.error(
    JSON.stringify({
      level: "warn",
      at: "enrollments",
      note: "notification insert failed (best-effort)",
      type,
      error: error instanceof Error ? error.name : "UnknownError",
    }),
  );
}

function mapJoinRpcError(message: string): { code: "FORBIDDEN" | "INTERNAL_ERROR"; message: string; status: number } {
  if (/student is not authorized/i.test(message)) {
    return {
      code: "FORBIDDEN",
      message: "Only students can join a batch with a code.",
      status: 403,
    };
  }

  return {
    code: "INTERNAL_ERROR",
    message: "An unexpected error occurred.",
    status: 500,
  };
}

function mapRespondRpcError(message: string): {
  code: "FORBIDDEN" | "ENROLLMENT_NOT_FOUND" | "ENROLLMENT_NOT_PENDING" | "INTERNAL_ERROR";
  message: string;
  status: number;
} {
  if (/teacher plan is not active/i.test(message)) {
    return {
      code: "FORBIDDEN",
      message: "Only teachers with an active plan can manage enrollments.",
      status: 403,
    };
  }

  if (/teacher is not authorized/i.test(message) && !/for this enrollment/i.test(message)) {
    return {
      code: "FORBIDDEN",
      message: "Only teachers with an active plan can manage enrollments.",
      status: 403,
    };
  }

  if (/not authorized for this enrollment/i.test(message)) {
    return {
      code: "ENROLLMENT_NOT_FOUND",
      message: "Enrollment was not found.",
      status: 404,
    };
  }

  if (/only requested enrollments can be answered/i.test(message)) {
    return {
      code: "ENROLLMENT_NOT_PENDING",
      message: "This enrollment is not pending a response.",
      status: 409,
    };
  }

  return {
    code: "INTERNAL_ERROR",
    message: "An unexpected error occurred.",
    status: 500,
  };
}
