import type { ReopenSubmissionResponse } from "@bujhchi/contracts";
import type { Json } from "@bujhchi/db";

import { errorResponse, getClientIp, jsonResponse, requestContext } from "../api/http";
import {
  beginIdempotentRequest,
  finishIdempotentRequest,
  getIdempotencyKey,
  hashRequestBody,
} from "../api/idempotency";
import { requireBearerStudentSession } from "../api/require-bearer-session";
import type { RateLimitResult } from "../api/rate-limit";
import { checkRateLimit } from "../api/rate-limit";
import { createServiceSupabaseClient } from "../api/supabase";
import { callStudentReopenSubmission } from "./rpc";

const REOPEN_LIMIT = 60;
const RATE_WINDOW_MS = 60_000;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type ReopenRow = { submission_id: string; status: string; reopen_count: number };

export async function handleReopenSubmission(request: Request, submissionId: string): Promise<Response> {
  const context = requestContext(request);
  const rateLimit = checkRateLimit("submissions:reopen", getClientIp(request), REOPEN_LIMIT, RATE_WINDOW_MS);

  try {
    return await handle(request, submissionId, context.requestId, rateLimit);
  } catch {
    return errorResponse("INTERNAL_ERROR", "An unexpected error occurred.", 500, context.requestId, rateLimit);
  }
}

async function handle(
  request: Request,
  submissionId: string,
  requestId: string,
  rateLimit: RateLimitResult,
): Promise<Response> {
  if (!rateLimit.allowed) {
    return errorResponse(
      "RATE_LIMIT_EXCEEDED",
      "Too many submission requests. Please try again shortly.",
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
      auth.reason === "forbidden" ? "Only students can reopen." : "Authentication is required.",
      auth.reason === "forbidden" ? 403 : 401,
      requestId,
      rateLimit,
    );
  }

  if (!UUID_PATTERN.test(submissionId)) {
    return errorResponse("VALIDATION_FAILED", "Submission id is invalid.", 400, requestId, rateLimit, [
      { field: "id", code: "custom", message: "id must be a UUID." },
    ]);
  }

  const service = createServiceSupabaseClient();
  const scope = `POST:/api/v1/submissions/${submissionId}/reopen`;
  const requestHash = hashRequestBody({ submission_id: submissionId });
  const idempotencyKey = getIdempotencyKey(request);
  const idempotency = await beginIdempotentRequest(service, scope, idempotencyKey, requestHash);

  const idempotencyFailure = idempotencyErrorResponse(idempotency, requestId, rateLimit);
  if (idempotencyFailure) {
    return idempotencyFailure;
  }
  if (idempotency.status === "replay") {
    return jsonResponse(idempotency.responseBody, idempotency.responseStatus, requestId, rateLimit);
  }

  const rpc = await callStudentReopenSubmission(auth.supabase, submissionId);
  if (rpc.error) {
    const mapped = mapReopenError(rpc.error.message);
    const body = errorBody(mapped.code, mapped.message, requestId);
    await finishIdempotentRequest(service, scope, idempotencyKey, "failed", mapped.status, body);
    return jsonResponse(body, mapped.status, requestId, rateLimit);
  }

  const row = (rpc.data ?? [])[0] as ReopenRow | undefined;
  if (!row?.submission_id) {
    const body = errorBody("INTERNAL_ERROR", "An unexpected error occurred.", requestId);
    await finishIdempotentRequest(service, scope, idempotencyKey, "failed", 500, body);
    return jsonResponse(body, 500, requestId, rateLimit);
  }

  const body: ReopenSubmissionResponse = {
    submission_id: row.submission_id,
    status: "in_progress",
    reopen_count: row.reopen_count,
  };
  await finishIdempotentRequest(
    service,
    scope,
    idempotencyKey,
    "succeeded",
    200,
    body as unknown as Json,
    "submissions",
    row.submission_id,
  );
  return jsonResponse(body, 200, requestId, rateLimit);
}

function mapReopenError(message: string): {
  code: "FORBIDDEN" | "REOPEN_NOT_ALLOWED" | "INTERNAL_ERROR";
  message: string;
  status: number;
} {
  if (/submission not found|student is not authorized/i.test(message)) {
    return { code: "FORBIDDEN", message: "You cannot reopen this work.", status: 403 };
  }
  if (/reopen not allowed/i.test(message)) {
    return {
      code: "REOPEN_NOT_ALLOWED",
      message: "This submission cannot be reopened.",
      status: 409,
    };
  }
  return { code: "INTERNAL_ERROR", message: "An unexpected error occurred.", status: 500 };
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

function errorBody(code: string, message: string, requestId: string): Json {
  return { error: { code, message, request_id: requestId } } as unknown as Json;
}
