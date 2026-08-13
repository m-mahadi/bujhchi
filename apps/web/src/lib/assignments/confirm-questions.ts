import type { ConfirmQuestionsResponse } from "@bujhchi/contracts";
import { parseConfirmQuestionsRequest } from "@bujhchi/contracts";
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
import { callTeacherConfirmAssignmentQuestions } from "./confirm-questions-rpc";

const CONFIRM_LIMIT = 30;
const RATE_WINDOW_MS = 60_000;

export async function handleConfirmQuestions(
  request: Request,
  assignmentId: string,
): Promise<Response> {
  const context = requestContext(request);
  const rateLimit = checkRateLimit(
    "assignments:confirm-questions",
    getClientIp(request),
    CONFIRM_LIMIT,
    RATE_WINDOW_MS,
  );

  try {
    return await handleConfirmQuestionsRequest(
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

async function handleConfirmQuestionsRequest(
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
        ? "Only teachers with an active plan can manage assignments."
        : "Authentication is required.",
      auth.reason === "forbidden" ? 403 : 401,
      requestId,
      rateLimit,
    );
  }

  if (!(await teacherHasActivePlan(auth.teacherId))) {
    return errorResponse(
      "FORBIDDEN",
      "Only teachers with an active plan can manage assignments.",
      403,
      requestId,
      rateLimit,
    );
  }

  const rawBody = await readJson(request);
  const parsed = parseConfirmQuestionsRequest(rawBody);
  if (!parsed.success) {
    return errorResponse(
      "VALIDATION_FAILED",
      "Confirm questions request is invalid.",
      400,
      requestId,
      rateLimit,
      parsed.details,
    );
  }

  if (parsed.data.assignment_id !== assignmentId) {
    return errorResponse(
      "VALIDATION_FAILED",
      "Confirm questions request is invalid.",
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

  const service = createServiceSupabaseClient();

  // Server-side QP↔MS guard: refuse to confirm a flagged mismatch unless the
  // teacher explicitly acknowledged it (the review-screen checkbox sends this).
  // Defense-in-depth so the warning can't be skipped by an API-only call.
  if (parsed.data.acknowledge_paper_mismatch !== true) {
    const { data: assignmentRow } = await service
      .from("assignments")
      .select("draft_extraction")
      .eq("id", assignmentId)
      .eq("teacher_id", auth.teacherId)
      .maybeSingle();
    const matchStatus = (
      assignmentRow?.draft_extraction as { match_assessment?: { status?: string } } | null
    )?.match_assessment?.status;
    if (matchStatus === "needs_review") {
      return errorResponse(
        "PAPER_MISMATCH_NOT_ACKNOWLEDGED",
        "This mark scheme may not match the question paper. Review the documents and confirm the match before locking.",
        409,
        requestId,
        rateLimit,
      );
    }
  }

  const scope = `POST:/api/v1/assignments/${assignmentId}/confirm-questions`;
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

  const rpc = await callTeacherConfirmAssignmentQuestions(auth.supabase, {
    assignmentId,
    questions: parsed.data.questions,
    acknowledgePaperMismatch: parsed.data.acknowledge_paper_mismatch === true,
  });

  if (rpc.error) {
    const mapped = mapConfirmRpcError(rpc.error.message);
    const body = {
      error: {
        code: mapped.code,
        message: mapped.message,
        request_id: requestId,
      },
    };
    await finishIdempotentRequest(
      service,
      scope,
      idempotencyKey,
      "failed",
      mapped.status,
      body,
    );
    return jsonResponse(body, mapped.status, requestId, rateLimit);
  }

  const row = rpc.data?.[0];
  if (
    !row?.assignment_id ||
    row.status !== "ready" ||
    row.extraction_status !== "confirmed" ||
    typeof row.total_max_marks !== "number"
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

  const body: ConfirmQuestionsResponse = {
    assignment_id: row.assignment_id,
    status: "ready",
    extraction_status: "confirmed",
    total_max_marks: row.total_max_marks,
    confirmed_question_count: row.confirmed_question_count,
  };

  await finishIdempotentRequest(
    service,
    scope,
    idempotencyKey,
    "succeeded",
    200,
    body as unknown as Json,
    "assignments",
    row.assignment_id,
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

function mapConfirmRpcError(message: string): { code: string; message: string; status: number } {
  if (/teacher plan is not active|not authorized/i.test(message)) {
    return {
      code: "FORBIDDEN",
      message: "Only teachers with an active plan can manage assignments.",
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

  if (/already delivered/i.test(message)) {
    return {
      code: "ASSIGNMENT_ALREADY_DELIVERED",
      message: "This assignment has already been delivered and cannot be changed.",
      status: 409,
    };
  }

  if (/extraction is not ready/i.test(message)) {
    return {
      code: "EXTRACTION_NOT_READY",
      message: "Question extraction must finish before you can confirm questions.",
      status: 409,
    };
  }

  if (/paper mismatch not acknowledged/i.test(message)) {
    return {
      code: "PAPER_MISMATCH_NOT_ACKNOWLEDGED",
      message:
        "This mark scheme may not match the question paper. Review the documents and confirm the match before locking.",
      status: 409,
    };
  }

  if (
    /questions payload|max_marks|selected questions|duplicate question_number|at least one selected/i.test(
      message,
    )
  ) {
    return {
      code: "VALIDATION_FAILED",
      message: "Confirm questions request is invalid.",
      status: 400,
    };
  }

  return {
    code: "INTERNAL_ERROR",
    message: "An unexpected error occurred.",
    status: 500,
  };
}
