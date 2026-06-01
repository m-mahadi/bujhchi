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
import { callStudentJoinBatchByCode } from "./join-batch-rpc";
import { callTeacherRespondToEnrollment } from "./respond-enrollment-rpc";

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

  return jsonResponse(body, 200, requestId, rateLimit);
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
