import type { InitiateUploadResponse, InitiateUploadUrl } from "@bujhchi/contracts";
import { parseInitiateUploadRequest } from "@bujhchi/contracts";
import type { Json } from "@bujhchi/db";

import { errorResponse, getClientIp, jsonResponse, readJson, requestContext } from "../api/http";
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
import { callStudentInitiateAnswerUpload } from "./rpc";
import { createAnswerImageSignedUploadUrl } from "./storage";

const INITIATE_LIMIT = 60;
const RATE_WINDOW_MS = 60_000;
const SCOPE = "POST:/api/v1/uploads/initiate";

type InitiateRow = {
  answer_upload_id: string;
  answer_upload_image_id: string;
  page_order: number;
  storage_path: string;
};

export async function handleInitiateUpload(request: Request): Promise<Response> {
  const context = requestContext(request);
  const rateLimit = checkRateLimit("uploads:initiate", getClientIp(request), INITIATE_LIMIT, RATE_WINDOW_MS);

  try {
    return await handleInitiateUploadRequest(request, context.requestId, rateLimit);
  } catch {
    return errorResponse("INTERNAL_ERROR", "An unexpected error occurred.", 500, context.requestId, rateLimit);
  }
}

async function handleInitiateUploadRequest(
  request: Request,
  requestId: string,
  rateLimit: RateLimitResult,
): Promise<Response> {
  if (!rateLimit.allowed) {
    return errorResponse(
      "RATE_LIMIT_EXCEEDED",
      "Too many upload requests. Please try again shortly.",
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
      auth.reason === "forbidden" ? "Only students can upload answers." : "Authentication is required.",
      auth.reason === "forbidden" ? 403 : 401,
      requestId,
      rateLimit,
    );
  }

  const rawBody = await readJson(request);
  const parsed = parseInitiateUploadRequest(rawBody);
  if (!parsed.success) {
    return errorResponse(
      "VALIDATION_FAILED",
      "Upload initiate request is invalid.",
      400,
      requestId,
      rateLimit,
      parsed.details,
    );
  }

  const service = createServiceSupabaseClient();
  const requestHash = hashRequestBody(parsed.data);
  const idempotencyKey = getIdempotencyKey(request);
  const idempotency = await beginIdempotentRequest(service, SCOPE, idempotencyKey, requestHash);

  const idempotencyFailure = idempotencyErrorResponse(idempotency, requestId, rateLimit);
  if (idempotencyFailure) {
    return idempotencyFailure;
  }
  if (idempotency.status === "replay") {
    return jsonResponse(idempotency.responseBody, idempotency.responseStatus, requestId, rateLimit);
  }

  // One successful grade per question (035): once any upload for this answer is
  // graded, a re-scan must be refused HERE too. Without this, a re-take racing an
  // in-flight grade resets the answer to 'uploaded' while the enqueue guard
  // refuses to grade it again, wedging the answer permanently ("Marking..."
  // forever). answer_uploads is admin-only under RLS, so this check needs the
  // service client; the student's ownership is enforced by the RPC below.
  const priorGraded = await service
    .from("answer_uploads")
    .select("id")
    .eq("submission_answer_id", parsed.data.submission_answer_id)
    .eq("outcome_type", "graded")
    .limit(1)
    .maybeSingle();
  if (priorGraded.data) {
    const body = errorBody(
      "ANSWER_ALREADY_GRADED",
      "This answer has already been marked. The first mark is final.",
      requestId,
    );
    await finishIdempotentRequest(service, SCOPE, idempotencyKey, "failed", 409, body);
    return jsonResponse(body, 409, requestId, rateLimit);
  }

  const rpc = await callStudentInitiateAnswerUpload(auth.supabase, {
    submissionAnswerId: parsed.data.submission_answer_id,
    pageCount: parsed.data.page_count,
  });

  if (rpc.error) {
    const mapped = mapInitiateRpcError(rpc.error.message);
    const body = errorBody(mapped.code, mapped.message, requestId);
    await finishIdempotentRequest(service, SCOPE, idempotencyKey, "failed", mapped.status, body);
    return jsonResponse(body, mapped.status, requestId, rateLimit);
  }

  const rows = (rpc.data ?? []) as InitiateRow[];
  if (rows.length === 0) {
    const body = errorBody("INTERNAL_ERROR", "An unexpected error occurred.", requestId);
    await finishIdempotentRequest(service, SCOPE, idempotencyKey, "failed", 500, body);
    return jsonResponse(body, 500, requestId, rateLimit);
  }

  const ordered = [...rows].sort((a, b) => a.page_order - b.page_order);
  const answerUploadId = ordered[0]!.answer_upload_id;
  const uploadUrls: InitiateUploadUrl[] = [];

  // Sign every page's upload URL concurrently (one round-trip each, in parallel)
  // rather than serially; keep order and the fail-fast-then-finish behaviour.
  const signedResults = await Promise.all(
    ordered.map((row) => createAnswerImageSignedUploadUrl(row.storage_path)),
  );
  for (let i = 0; i < ordered.length; i += 1) {
    const signed = signedResults[i]!;
    if (!signed.ok) {
      const body = errorBody(
        "STORAGE_UPLOAD_URL_FAILED",
        "Could not prepare the upload. Please try again.",
        requestId,
      );
      await finishIdempotentRequest(service, SCOPE, idempotencyKey, "failed", 500, body);
      return jsonResponse(body, 500, requestId, rateLimit);
    }
    const row = ordered[i]!;
    uploadUrls.push({
      page_index: row.page_order - 1,
      signed_upload_url: signed.signedUrl,
      answer_upload_image_id: row.answer_upload_image_id,
    });
  }

  const body: InitiateUploadResponse = { answer_upload_id: answerUploadId, upload_urls: uploadUrls };
  await finishIdempotentRequest(
    service,
    SCOPE,
    idempotencyKey,
    "succeeded",
    200,
    body as unknown as Json,
    "answer_uploads",
    answerUploadId,
  );
  return jsonResponse(body, 200, requestId, rateLimit);
}

function mapInitiateRpcError(message: string): {
  code: "FORBIDDEN" | "VALIDATION_FAILED" | "UPLOAD_WINDOW_CLOSED" | "INTERNAL_ERROR";
  message: string;
  status: number;
} {
  if (/submission answer not found|student is not authorized/i.test(message)) {
    return { code: "FORBIDDEN", message: "You cannot upload to this answer.", status: 403 };
  }
  if (/upload window closed/i.test(message)) {
    return {
      code: "UPLOAD_WINDOW_CLOSED",
      message: "The upload window for this assignment has closed.",
      status: 409,
    };
  }
  if (/out of range/i.test(message)) {
    return { code: "VALIDATION_FAILED", message: "page_count is out of range.", status: 400 };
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
