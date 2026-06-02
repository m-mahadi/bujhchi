import type { SubmitSubmissionResponse } from "@bujhchi/contracts";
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
import { callStudentSubmitSubmission } from "./rpc";

const SUBMIT_LIMIT = 60;
const RATE_WINDOW_MS = 60_000;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type SubmitRow = { submission_id: string; status: string; submitted_at: string };

export async function handleSubmitSubmission(request: Request, submissionId: string): Promise<Response> {
  const context = requestContext(request);
  const rateLimit = checkRateLimit("submissions:submit", getClientIp(request), SUBMIT_LIMIT, RATE_WINDOW_MS);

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
      auth.reason === "forbidden" ? "Only students can submit." : "Authentication is required.",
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
  const scope = `POST:/api/v1/submissions/${submissionId}/submit`;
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

  const rpc = await callStudentSubmitSubmission(auth.supabase, submissionId);
  if (rpc.error) {
    const mapped = mapSubmitError(rpc.error.message);
    const body = errorBody(mapped.code, mapped.message, requestId);
    await finishIdempotentRequest(service, scope, idempotencyKey, "failed", mapped.status, body);
    return jsonResponse(body, mapped.status, requestId, rateLimit);
  }

  const row = (rpc.data ?? [])[0] as SubmitRow | undefined;
  if (!row?.submission_id) {
    const body = errorBody("INTERNAL_ERROR", "An unexpected error occurred.", requestId);
    await finishIdempotentRequest(service, scope, idempotencyKey, "failed", 500, body);
    return jsonResponse(body, 500, requestId, rateLimit);
  }

  const body: SubmitSubmissionResponse = {
    submission_id: row.submission_id,
    status: "submitted",
    submitted_at: new Date(row.submitted_at).toISOString(),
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

function mapSubmitError(message: string): {
  code: "FORBIDDEN" | "DELIVERY_CLOSED" | "INTERNAL_ERROR";
  message: string;
  status: number;
} {
  if (/submission not found|student is not authorized/i.test(message)) {
    return { code: "FORBIDDEN", message: "You cannot submit this work.", status: 403 };
  }
  if (/delivery closed/i.test(message)) {
    return { code: "DELIVERY_CLOSED", message: "This assignment is closed for submission.", status: 409 };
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
