import type { DeliverAssignmentResponse, QuestionsSnapshot } from "@bujhchi/contracts";
import { parseDeliverAssignmentRequest } from "@bujhchi/contracts";
import type { Json } from "@bujhchi/db";

import { errorResponse, getClientIp, jsonResponse, readJson, requestContext } from "../api/http";
import {
  beginIdempotentRequest,
  finishIdempotentRequest,
  getIdempotencyKey,
  hashRequestBody,
} from "../api/idempotency";
import { requireBearerTeacherSession } from "../api/require-bearer-session";
import type { RateLimitResult } from "../api/rate-limit";
import { checkRateLimit } from "../api/rate-limit";
import { createServiceSupabaseClient } from "../api/supabase";
import { teacherHasActivePlan } from "./assignment-ownership";
import { callTeacherDeliverAssignment } from "./deliver-rpc";

const DELIVER_LIMIT = 30;
const RATE_WINDOW_MS = 60_000;

type DeliverErrorCode =
  | "DEADLINE_IN_PAST"
  | "ASSIGNMENT_NOT_CONFIRMED"
  | "DELIVERY_ALREADY_EXISTS";

export async function handleDeliverAssignment(
  request: Request,
  assignmentId: string,
): Promise<Response> {
  const context = requestContext(request);
  const rateLimit = checkRateLimit(
    "assignments:deliver",
    getClientIp(request),
    DELIVER_LIMIT,
    RATE_WINDOW_MS,
  );

  try {
    return await handleDeliverAssignmentRequest(
      request,
      assignmentId,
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

async function handleDeliverAssignmentRequest(
  request: Request,
  assignmentId: string,
  requestId: string,
  rateLimit: RateLimitResult,
): Promise<Response> {
  if (!rateLimit.allowed) {
    return errorResponse(
      "RATE_LIMIT_EXCEEDED",
      "Too many assignment requests. Please try again shortly.",
      429,
      requestId,
      rateLimit,
      undefined,
      { "Retry-After": String(rateLimit.retryAfterSeconds ?? 1) },
    );
  }

  const auth = await requireBearerTeacherSession(request);
  if (!auth.ok) {
    return errorResponse(
      auth.reason === "forbidden" ? "FORBIDDEN" : "UNAUTHORIZED",
      auth.reason === "forbidden"
        ? "Only teachers with an active plan can deliver assignments."
        : "Authentication is required.",
      auth.reason === "forbidden" ? 403 : 401,
      requestId,
      rateLimit,
    );
  }

  if (!(await teacherHasActivePlan(auth.teacherId))) {
    return errorResponse(
      "FORBIDDEN",
      "Only teachers with an active plan can deliver assignments.",
      403,
      requestId,
      rateLimit,
    );
  }

  const rawBody = await readJson(request);
  const parsed = parseDeliverAssignmentRequest(rawBody);
  if (!parsed.success) {
    return errorResponse(
      "VALIDATION_FAILED",
      "Deliver assignment request is invalid.",
      400,
      requestId,
      rateLimit,
      parsed.details,
    );
  }

  if (parsed.data.assignment_id !== assignmentId) {
    return errorResponse(
      "VALIDATION_FAILED",
      "Deliver assignment request is invalid.",
      400,
      requestId,
      rateLimit,
      [
        {
          field: "assignment_id",
          code: "custom",
          message: "assignment_id must match the path parameter.",
        },
      ],
    );
  }

  if (Date.parse(parsed.data.deadline) <= Date.now()) {
    return deliverErrorResponse(
      "DEADLINE_IN_PAST",
      "Deadline must be in the future.",
      422,
      requestId,
      rateLimit,
    );
  }

  const service = createServiceSupabaseClient();
  const scope = `POST:/api/v1/assignments/${assignmentId}/deliver`;
  const requestHash = hashRequestBody(parsed.data);
  const idempotencyKey = getIdempotencyKey(request);
  const idempotency = await beginIdempotentRequest(service, scope, idempotencyKey, requestHash);

  const idempotencyFailure = idempotencyErrorResponse(idempotency, requestId, rateLimit);
  if (idempotencyFailure) {
    return idempotencyFailure;
  }

  if (idempotency.status === "replay") {
    return jsonResponse(idempotency.responseBody, idempotency.responseStatus, requestId, rateLimit);
  }

  const rpc = await callTeacherDeliverAssignment(auth.supabase, {
    assignmentId,
    batchId: parsed.data.batch_id,
    deadline: parsed.data.deadline,
  });

  if (rpc.error) {
    const mapped = mapDeliverRpcError(rpc.error.message);
    const body = createDeliverErrorBody(mapped.code, mapped.message, requestId);
    await finishIdempotentRequest(
      service,
      scope,
      idempotencyKey,
      "failed",
      mapped.status,
      body as unknown as Json,
    );
    return jsonResponse(body, mapped.status, requestId, rateLimit);
  }

  const row = rpc.data?.[0];
  if (
    !row?.delivery_id ||
    !row.deadline ||
    !isQuestionsSnapshot(row.questions_snapshot) ||
    typeof row.submissions_created !== "number"
  ) {
    const body = {
      error: {
        code: "INTERNAL_ERROR",
        message: "An unexpected error occurred.",
        request_id: requestId,
      },
    };
    await finishIdempotentRequest(service, scope, idempotencyKey, "failed", 500, body);
    return jsonResponse(body, 500, requestId, rateLimit);
  }

  const body: DeliverAssignmentResponse = {
    delivery_id: row.delivery_id,
    deadline: new Date(row.deadline).toISOString(),
    questions_snapshot: row.questions_snapshot,
    submissions_created: row.submissions_created,
  };

  await finishIdempotentRequest(
    service,
    scope,
    idempotencyKey,
    "succeeded",
    200,
    body as unknown as Json,
    "assignment_deliveries",
    row.delivery_id,
  );

  return jsonResponse(body, 200, requestId, rateLimit);
}

function idempotencyErrorResponse(
  idempotency: Awaited<ReturnType<typeof beginIdempotentRequest>>,
  requestId: string,
  rateLimit: RateLimitResult,
): Response | null {
  if (idempotency.status === "missing" || idempotency.status === "invalid") {
    return errorResponse(
      "IDEMPOTENCY_KEY_REQUIRED",
      "This request requires a valid Idempotency-Key header.",
      400,
      requestId,
      rateLimit,
    );
  }

  if (idempotency.status === "reused") {
    return errorResponse(
      "IDEMPOTENCY_KEY_REUSED",
      "This idempotency key was used with a different request.",
      422,
      requestId,
      rateLimit,
    );
  }

  if (idempotency.status === "in_flight") {
    return errorResponse(
      "IDEMPOTENCY_IN_PROGRESS",
      "A request with this idempotency key is already in progress.",
      409,
      requestId,
      rateLimit,
      undefined,
      { "Retry-After": "1" },
    );
  }

  return null;
}

function mapDeliverRpcError(
  message: string,
): { code: "FORBIDDEN" | "ASSIGNMENT_NOT_FOUND" | "BATCH_NOT_FOUND" | DeliverErrorCode | "INTERNAL_ERROR"; message: string; status: number } {
  if (/teacher plan is not active|teacher is not authorized/i.test(message)) {
    return {
      code: "FORBIDDEN",
      message: "Only teachers with an active plan can deliver assignments.",
      status: 403,
    };
  }

  if (/assignment not found/i.test(message)) {
    return {
      code: "ASSIGNMENT_NOT_FOUND",
      message: "Assignment was not found.",
      status: 404,
    };
  }

  if (/batch not found/i.test(message)) {
    return {
      code: "BATCH_NOT_FOUND",
      message: "Batch was not found.",
      status: 404,
    };
  }

  if (/deadline must be in the future/i.test(message)) {
    return {
      code: "DEADLINE_IN_PAST",
      message: "Deadline must be in the future.",
      status: 422,
    };
  }

  if (/assignment is not confirmed/i.test(message)) {
    return {
      code: "ASSIGNMENT_NOT_CONFIRMED",
      message: "Assignment must be ready and confirmed before delivery.",
      status: 422,
    };
  }

  if (/delivery already exists/i.test(message)) {
    return {
      code: "DELIVERY_ALREADY_EXISTS",
      message: "This assignment has already been delivered to this batch.",
      status: 409,
    };
  }

  return {
    code: "INTERNAL_ERROR",
    message: "An unexpected error occurred.",
    status: 500,
  };
}

function deliverErrorResponse(
  code: DeliverErrorCode,
  message: string,
  status: number,
  requestId: string,
  rateLimit: RateLimitResult,
): Response {
  return jsonResponse(createDeliverErrorBody(code, message, requestId), status, requestId, rateLimit);
}

function createDeliverErrorBody(
  code: DeliverErrorCode | "FORBIDDEN" | "ASSIGNMENT_NOT_FOUND" | "BATCH_NOT_FOUND" | "INTERNAL_ERROR",
  message: string,
  requestId: string,
) {
  return {
    error: {
      code,
      message,
      request_id: requestId,
    },
  };
}

function isQuestionsSnapshot(value: unknown): value is QuestionsSnapshot {
  if (!value || typeof value !== "object") {
    return false;
  }

  const snapshot = value as QuestionsSnapshot;
  return (
    snapshot.schema_version === 1 &&
    Array.isArray(snapshot.questions) &&
    typeof snapshot.total_max_marks === "number" &&
    snapshot.questions.every(
      (question) =>
        typeof question.display_order === "number" &&
        typeof question.question_number === "string" &&
        typeof question.question_text === "string" &&
        typeof question.max_marks === "number",
    )
  );
}
