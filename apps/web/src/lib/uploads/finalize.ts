import type { FinalizeUploadResponse } from "@bujhchi/contracts";
import { parseFinalizeUploadRequest } from "@bujhchi/contracts";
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
import { callStudentFinalizeAnswerUpload } from "./rpc";

const FINALIZE_LIMIT = 60;
const RATE_WINDOW_MS = 60_000;

type FinalizeRow = { answer_upload_id: string; status: string };
type EnqueueLiveGradingRow = { enqueued: boolean; reason: string | null };
type EnqueueLiveGradingClient = {
  rpc: (
    fn: "enqueue_live_grading_job",
    args: { p_answer_upload_id: string },
  ) => Promise<{
    data: EnqueueLiveGradingRow[] | null;
    error: { message: string; code?: string } | null;
  }>;
};
type EnqueueAiAssistClient = {
  rpc: (
    fn: "enqueue_ai_assist_grading_job",
    args: { p_answer_upload_id: string },
  ) => Promise<{ data: EnqueueLiveGradingRow[] | null; error: { message: string; code?: string } | null }>;
};

export async function handleFinalizeUpload(request: Request, answerUploadId: string): Promise<Response> {
  const context = requestContext(request);
  const rateLimit = checkRateLimit("uploads:finalize", getClientIp(request), FINALIZE_LIMIT, RATE_WINDOW_MS);

  try {
    return await handleFinalizeUploadRequest(request, answerUploadId, context.requestId, rateLimit);
  } catch {
    return errorResponse("INTERNAL_ERROR", "An unexpected error occurred.", 500, context.requestId, rateLimit);
  }
}

async function handleFinalizeUploadRequest(
  request: Request,
  answerUploadId: string,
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
  const parsed = parseFinalizeUploadRequest(rawBody);
  if (!parsed.success) {
    return errorResponse(
      "VALIDATION_FAILED",
      "Upload finalize request is invalid.",
      400,
      requestId,
      rateLimit,
      parsed.details,
    );
  }

  if (parsed.data.answer_upload_id !== answerUploadId) {
    return errorResponse("VALIDATION_FAILED", "Upload finalize request is invalid.", 400, requestId, rateLimit, [
      { field: "answer_upload_id", code: "custom", message: "answer_upload_id must match the path parameter." },
    ]);
  }

  const service = createServiceSupabaseClient();
  const scope = `POST:/api/v1/uploads/${answerUploadId}/finalize`;
  const requestHash = hashRequestBody(parsed.data);
  const idempotencyKey = getIdempotencyKey(request);
  const idempotency = await beginIdempotentRequest(service, scope, idempotencyKey, requestHash);

  const idempotencyFailure = idempotencyErrorResponse(idempotency, requestId, rateLimit);
  if (idempotencyFailure) {
    return idempotencyFailure;
  }
  if (idempotency.status === "replay") {
    const replayedAnswerUploadId = getFinalizedAnswerUploadId(idempotency.responseBody);
    if (replayedAnswerUploadId) {
      await enqueueLiveGradingBestEffort(service, replayedAnswerUploadId, requestId);
    }
    return jsonResponse(idempotency.responseBody, idempotency.responseStatus, requestId, rateLimit);
  }

  const rpc = await callStudentFinalizeAnswerUpload(auth.supabase, {
    answerUploadId,
    pagesUploaded: parsed.data.pages_uploaded,
  });

  if (rpc.error) {
    const mapped = mapFinalizeRpcError(rpc.error.message);
    const body = errorBody(mapped.code, mapped.message, requestId);
    await finishIdempotentRequest(service, scope, idempotencyKey, "failed", mapped.status, body);
    return jsonResponse(body, mapped.status, requestId, rateLimit);
  }

  const row = (rpc.data ?? [])[0] as FinalizeRow | undefined;
  if (!row?.answer_upload_id) {
    const body = errorBody("INTERNAL_ERROR", "An unexpected error occurred.", requestId);
    await finishIdempotentRequest(service, scope, idempotencyKey, "failed", 500, body);
    return jsonResponse(body, 500, requestId, rateLimit);
  }

  // Live grading: kick off immediate marking for this answer so the student
  // gets feedback while still working. Best-effort; the deadline batch run
  // remains the safety net.
  await enqueueLiveGradingBestEffort(service, row.answer_upload_id, requestId);

  const body: FinalizeUploadResponse = { answer_upload_id: row.answer_upload_id, status: "uploaded" };
  await finishIdempotentRequest(
    service,
    scope,
    idempotencyKey,
    "succeeded",
    200,
    body as unknown as Json,
    "answer_uploads",
    row.answer_upload_id,
  );
  return jsonResponse(body, 200, requestId, rateLimit);
}

function mapFinalizeRpcError(message: string): {
  code: "FORBIDDEN" | "VALIDATION_FAILED" | "UPLOAD_WINDOW_CLOSED" | "INTERNAL_ERROR";
  message: string;
  status: number;
} {
  if (/answer upload not found|student is not authorized/i.test(message)) {
    return { code: "FORBIDDEN", message: "You cannot finalize this upload.", status: 403 };
  }
  // Block 26: finalize past the post-close grace window.
  if (/upload window closed/i.test(message)) {
    return {
      code: "UPLOAD_WINDOW_CLOSED",
      message: "The upload window for this assignment has closed.",
      status: 409,
    };
  }
  if (/out of range/i.test(message)) {
    return { code: "VALIDATION_FAILED", message: "pages_uploaded is out of range.", status: 400 };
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

function getFinalizedAnswerUploadId(body: Json): string | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return null;
  }
  const candidate = body as { answer_upload_id?: unknown; status?: unknown };
  return candidate.status === "uploaded" && typeof candidate.answer_upload_id === "string"
    ? candidate.answer_upload_id
    : null;
}

async function enqueueLiveGradingBestEffort(
  service: ReturnType<typeof createServiceSupabaseClient>,
  answerUploadId: string,
  requestId: string,
): Promise<void> {
  try {
    const result = await (service as unknown as EnqueueLiveGradingClient).rpc(
      "enqueue_live_grading_job",
      { p_answer_upload_id: answerUploadId },
    );

    if (result.error) {
      console.warn(
        JSON.stringify({
          level: "warn",
          at: "uploads.finalize.enqueue_live_grading_job",
          request_id: requestId,
          code: result.error.code ?? null,
          message: result.error.message,
        }),
      );
      return;
    }

    const row = result.data?.[0];
    if (row?.enqueued !== true) {
      console.warn(
        JSON.stringify({
          level: "warn",
          at: "uploads.finalize.enqueue_live_grading_job",
          request_id: requestId,
          reason: row?.reason ?? "unknown",
        }),
      );
    }
  } catch (error) {
    console.warn(
      JSON.stringify({
        level: "warn",
        at: "uploads.finalize.enqueue_live_grading_job",
        request_id: requestId,
        error: error instanceof Error ? error.name : "UnknownError",
      }),
    );
  }

  try {
    const assist = await (service as unknown as EnqueueAiAssistClient).rpc(
      "enqueue_ai_assist_grading_job",
      { p_answer_upload_id: answerUploadId },
    );
    if (assist.error) {
      console.warn(JSON.stringify({ level: "warn", at: "uploads.finalize.enqueue_ai_assist_grading_job", request_id: requestId, code: assist.error.code ?? null }));
    }
  } catch (error) {
    console.warn(JSON.stringify({ level: "warn", at: "uploads.finalize.enqueue_ai_assist_grading_job", request_id: requestId, error: error instanceof Error ? error.name : "UnknownError" }));
  }
}
