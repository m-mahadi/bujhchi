import type {
  SelfPracticeFinalizeAnswerUploadResponse,
  SelfPracticeInitiateAnswerUploadResponse,
  SelfPracticeInitiateAnswerUploadUrl,
  SelfPracticeQuestionResult,
  SelfPracticeResultsResponse,
} from "@bujhchi/contracts";
import {
  parseSelfPracticeFinalizeAnswerUploadRequest,
  parseSelfPracticeInitiateAnswerUploadRequest,
} from "@bujhchi/contracts";
import type { Json } from "@bujhchi/db";

import type { ApiErrorCode } from "../api/errors";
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
import { createAnswerImageSignedUploadUrl } from "../uploads/storage";
import {
  callFinalizeSelfPracticeAnswerUpload,
  callInitiateSelfPracticeAnswerUpload,
  type InitiateSelfPracticeAnswerRow,
} from "./answers-rpc";

const INITIATE_LIMIT = 60;
const FINALIZE_LIMIT = 60;
const RESULTS_LIMIT = 120;
const RATE_WINDOW_MS = 60_000;

function errorBody(code: ApiErrorCode, message: string, requestId: string): Json {
  return { error: { code, message, request_id: requestId } } as unknown as Json;
}

function unauthorizedResponse(
  reason: "unauthorized" | "forbidden",
  requestId: string,
  rateLimit: RateLimitResult,
): Response {
  return errorResponse(
    reason === "forbidden" ? "FORBIDDEN" : "UNAUTHORIZED",
    reason === "forbidden"
      ? "Only students can manage self-practice answers."
      : "Authentication is required.",
    reason === "forbidden" ? 403 : 401,
    requestId,
    rateLimit,
  );
}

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

// ---------------------------------------------------------------------------
// POST /api/v1/self-practice/sessions/:id/answers/initiate
// ---------------------------------------------------------------------------

function mapInitiateRpcError(message: string): { code: ApiErrorCode; message: string; status: number } {
  if (/SESSION_NOT_READY/i.test(message)) {
    return {
      code: "SELF_PRACTICE_SESSION_NOT_READY",
      message: "Setup is not complete for this session yet.",
      status: 409,
    };
  }
  if (/SESSION_NOT_ACTIVE/i.test(message)) {
    return {
      code: "SELF_PRACTICE_SESSION_NOT_FOUND",
      message: "This session is no longer active.",
      status: 409,
    };
  }
  if (/QUESTION_NOT_FOUND/i.test(message)) {
    return {
      code: "SELF_PRACTICE_QUESTION_NOT_FOUND",
      message: "That question is not part of this session.",
      status: 404,
    };
  }
  if (/session not found|not authorized/i.test(message)) {
    return { code: "FORBIDDEN", message: "You cannot upload to this session.", status: 403 };
  }
  if (/out of range/i.test(message)) {
    return { code: "VALIDATION_FAILED", message: "page_count is out of range.", status: 400 };
  }
  return { code: "INTERNAL_ERROR", message: "An unexpected error occurred.", status: 500 };
}

export async function handleInitiateAnswerUpload(request: Request, sessionId: string): Promise<Response> {
  const context = requestContext(request);
  const rateLimit = checkRateLimit(
    "self-practice:answer-initiate",
    getClientIp(request),
    INITIATE_LIMIT,
    RATE_WINDOW_MS,
  );
  try {
    return await handleInitiateAnswerUploadRequest(request, sessionId, context.requestId, rateLimit);
  } catch {
    return errorResponse("INTERNAL_ERROR", "An unexpected error occurred.", 500, context.requestId, rateLimit);
  }
}

async function handleInitiateAnswerUploadRequest(
  request: Request,
  sessionId: string,
  requestId: string,
  rateLimit: RateLimitResult,
): Promise<Response> {
  if (!rateLimit.allowed) return rateLimitedResponse(requestId, rateLimit);

  const auth = await requireBearerStudentSession(request);
  if (!auth.ok) return unauthorizedResponse(auth.reason, requestId, rateLimit);

  const rawBody = await readJson(request);
  const parsed = parseSelfPracticeInitiateAnswerUploadRequest(rawBody);
  if (!parsed.success) {
    return errorResponse("VALIDATION_FAILED", "Answer upload initiate request is invalid.", 400, requestId, rateLimit, parsed.details);
  }

  const service = createServiceSupabaseClient();
  const scope = `POST:/api/v1/self-practice/sessions/${sessionId}/answers/initiate`;
  const requestHash = hashRequestBody(parsed.data);
  const idempotencyKey = getIdempotencyKey(request);
  const idempotency = await beginIdempotentRequest(service, scope, idempotencyKey, requestHash);

  const idempotencyFailure = idempotencyErrorResponse(idempotency, requestId, rateLimit);
  if (idempotencyFailure) return idempotencyFailure;
  if (idempotency.status === "replay") {
    return jsonResponse(idempotency.responseBody, idempotency.responseStatus, requestId, rateLimit);
  }

  const rpc = await callInitiateSelfPracticeAnswerUpload(auth.supabase, {
    sessionId,
    questionNumber: parsed.data.question_number,
    pageCount: parsed.data.page_count,
  });

  if (rpc.error) {
    const mapped = mapInitiateRpcError(rpc.error.message);
    const body = errorBody(mapped.code, mapped.message, requestId);
    await finishIdempotentRequest(service, scope, idempotencyKey, "failed", mapped.status, body);
    return jsonResponse(body, mapped.status, requestId, rateLimit);
  }

  const rows = (rpc.data ?? []) as InitiateSelfPracticeAnswerRow[];
  if (rows.length === 0) {
    const body = errorBody("INTERNAL_ERROR", "An unexpected error occurred.", requestId);
    await finishIdempotentRequest(service, scope, idempotencyKey, "failed", 500, body);
    return jsonResponse(body, 500, requestId, rateLimit);
  }

  const ordered = [...rows].sort((a, b) => a.page_order - b.page_order);
  const answerUploadId = ordered[0]!.answer_upload_id;
  const selfPracticeAnswerId = ordered[0]!.self_practice_answer_id;
  const uploadUrls: SelfPracticeInitiateAnswerUploadUrl[] = [];

  // Sign every page's upload URL concurrently (one round-trip each, in parallel)
  // rather than serially; keep order and the fail-fast-then-finish behaviour.
  const signedResults = await Promise.all(
    ordered.map((row) => createAnswerImageSignedUploadUrl(row.storage_path)),
  );
  for (let i = 0; i < ordered.length; i += 1) {
    const signed = signedResults[i]!;
    if (!signed.ok) {
      const body = errorBody("STORAGE_UPLOAD_URL_FAILED", "Could not prepare the upload. Please try again.", requestId);
      await finishIdempotentRequest(service, scope, idempotencyKey, "failed", 500, body);
      return jsonResponse(body, 500, requestId, rateLimit);
    }
    const row = ordered[i]!;
    uploadUrls.push({
      page_index: row.page_order - 1,
      signed_upload_url: signed.signedUrl,
      answer_upload_image_id: row.answer_upload_image_id,
    });
  }

  const responseBody: SelfPracticeInitiateAnswerUploadResponse = {
    self_practice_answer_id: selfPracticeAnswerId,
    answer_upload_id: answerUploadId,
    upload_urls: uploadUrls,
  };
  await finishIdempotentRequest(
    service,
    scope,
    idempotencyKey,
    "succeeded",
    200,
    responseBody as unknown as Json,
    "self_practice_answer_uploads",
    answerUploadId,
  );
  return jsonResponse(responseBody, 200, requestId, rateLimit);
}

// ---------------------------------------------------------------------------
// POST /api/v1/self-practice/sessions/:id/answers/:answerUploadId/finalize
// ---------------------------------------------------------------------------

function mapFinalizeRpcError(message: string): { code: ApiErrorCode; message: string; status: number } {
  if (/answer upload not found|not authorized/i.test(message)) {
    return { code: "FORBIDDEN", message: "You cannot finalize this upload.", status: 403 };
  }
  if (/out of range/i.test(message)) {
    return { code: "VALIDATION_FAILED", message: "pages_uploaded is out of range.", status: 400 };
  }
  return { code: "INTERNAL_ERROR", message: "An unexpected error occurred.", status: 500 };
}

export async function handleFinalizeAnswerUpload(
  request: Request,
  sessionId: string,
  answerUploadId: string,
): Promise<Response> {
  const context = requestContext(request);
  const rateLimit = checkRateLimit(
    "self-practice:answer-finalize",
    getClientIp(request),
    FINALIZE_LIMIT,
    RATE_WINDOW_MS,
  );
  try {
    return await handleFinalizeAnswerUploadRequest(request, sessionId, answerUploadId, context.requestId, rateLimit);
  } catch {
    return errorResponse("INTERNAL_ERROR", "An unexpected error occurred.", 500, context.requestId, rateLimit);
  }
}

async function handleFinalizeAnswerUploadRequest(
  request: Request,
  sessionId: string,
  answerUploadId: string,
  requestId: string,
  rateLimit: RateLimitResult,
): Promise<Response> {
  if (!rateLimit.allowed) return rateLimitedResponse(requestId, rateLimit);

  const auth = await requireBearerStudentSession(request);
  if (!auth.ok) return unauthorizedResponse(auth.reason, requestId, rateLimit);

  const rawBody = await readJson(request);
  const parsed = parseSelfPracticeFinalizeAnswerUploadRequest(rawBody);
  if (!parsed.success) {
    return errorResponse("VALIDATION_FAILED", "Answer finalize request is invalid.", 400, requestId, rateLimit, parsed.details);
  }
  if (parsed.data.answer_upload_id !== answerUploadId) {
    return errorResponse("VALIDATION_FAILED", "Answer finalize request is invalid.", 400, requestId, rateLimit, [
      { field: "answer_upload_id", code: "custom", message: "answer_upload_id must match the path parameter." },
    ]);
  }

  const service = createServiceSupabaseClient();
  const scope = `POST:/api/v1/self-practice/sessions/${sessionId}/answers/${answerUploadId}/finalize`;
  const requestHash = hashRequestBody(parsed.data);
  const idempotencyKey = getIdempotencyKey(request);
  const idempotency = await beginIdempotentRequest(service, scope, idempotencyKey, requestHash);

  const idempotencyFailure = idempotencyErrorResponse(idempotency, requestId, rateLimit);
  if (idempotencyFailure) return idempotencyFailure;
  if (idempotency.status === "replay") {
    return jsonResponse(idempotency.responseBody, idempotency.responseStatus, requestId, rateLimit);
  }

  const rpc = await callFinalizeSelfPracticeAnswerUpload(auth.supabase, {
    answerUploadId,
    pagesUploaded: parsed.data.pages_uploaded,
  });

  if (rpc.error) {
    const mapped = mapFinalizeRpcError(rpc.error.message);
    const body = errorBody(mapped.code, mapped.message, requestId);
    await finishIdempotentRequest(service, scope, idempotencyKey, "failed", mapped.status, body);
    return jsonResponse(body, mapped.status, requestId, rateLimit);
  }

  const row = (rpc.data ?? [])[0];
  if (!row?.answer_upload_id) {
    const body = errorBody("INTERNAL_ERROR", "An unexpected error occurred.", requestId);
    await finishIdempotentRequest(service, scope, idempotencyKey, "failed", 500, body);
    return jsonResponse(body, 500, requestId, rateLimit);
  }

  const responseBody: SelfPracticeFinalizeAnswerUploadResponse = {
    answer_upload_id: row.answer_upload_id,
    status: "uploaded",
  };
  await finishIdempotentRequest(
    service,
    scope,
    idempotencyKey,
    "succeeded",
    200,
    responseBody as unknown as Json,
    "self_practice_answer_uploads",
    row.answer_upload_id,
  );
  return jsonResponse(responseBody, 200, requestId, rateLimit);
}

// ---------------------------------------------------------------------------
// GET /api/v1/self-practice/sessions/:id/results
// ---------------------------------------------------------------------------

export async function handleGetResults(request: Request, sessionId: string): Promise<Response> {
  const context = requestContext(request);
  const rateLimit = checkRateLimit(
    "self-practice:results",
    getClientIp(request),
    RESULTS_LIMIT,
    RATE_WINDOW_MS,
  );
  try {
    return await handleGetResultsRequest(request, sessionId, context.requestId, rateLimit);
  } catch {
    return errorResponse("INTERNAL_ERROR", "An unexpected error occurred.", 500, context.requestId, rateLimit);
  }
}

async function handleGetResultsRequest(
  request: Request,
  sessionId: string,
  requestId: string,
  rateLimit: RateLimitResult,
): Promise<Response> {
  if (!rateLimit.allowed) return rateLimitedResponse(requestId, rateLimit);

  const auth = await requireBearerStudentSession(request);
  if (!auth.ok) return unauthorizedResponse(auth.reason, requestId, rateLimit);

  // RLS scopes both reads to the student's own session.
  const sessionRead = await auth.supabase
    .from("self_practice_sessions")
    .select("id")
    .eq("id", sessionId)
    .maybeSingle();
  if (sessionRead.error) {
    return errorResponse("INTERNAL_ERROR", "An unexpected error occurred.", 500, requestId, rateLimit);
  }
  if (!sessionRead.data) {
    return errorResponse("SELF_PRACTICE_SESSION_NOT_FOUND", "Self-practice session not found.", 404, requestId, rateLimit);
  }

  const answers = await auth.supabase
    .from("self_practice_answers")
    .select("question_number, status, awarded_marks, max_marks")
    .eq("self_practice_session_id", sessionId);
  if (answers.error) {
    return errorResponse("INTERNAL_ERROR", "An unexpected error occurred.", 500, requestId, rateLimit);
  }

  // Released grades carry the student feedback + tags (mark scheme is never on
  // this table, and the RLS gate already requires results_released_at).
  // A re-scanned question has one grade row PER upload; order oldest-first so
  // the map's last-write-wins keeps the newest grade — otherwise stale feedback
  // from a previous scan can show against the current answer's marks.
  const grades = await auth.supabase
    .from("self_practice_grade_results")
    .select("question_number, student_feedback, tags, subpart_breakdown, results_released_at, created_at")
    .eq("self_practice_session_id", sessionId)
    .order("created_at", { ascending: true });
  if (grades.error) {
    return errorResponse("INTERNAL_ERROR", "An unexpected error occurred.", 500, requestId, rateLimit);
  }

  type GradeRow = {
    student_feedback: string;
    tags: string[];
    subpart_breakdown: SelfPracticeQuestionResult["subpart_breakdown"];
    results_released_at: string | null;
  };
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
  const gradeByQuestion = new Map<string, GradeRow>();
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
