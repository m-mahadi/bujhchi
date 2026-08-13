import type {
  CreateSessionResponse,
  DeleteSessionResponse,
  ExtractedSelfPracticeQuestion,
  SelfPracticeSessionListResponse,
  SelfPracticeSessionStatusResponse,
  SelfPracticeSessionType,
  SelfPracticeStartSetupResponse,
  SelfPracticeUploadResponse,
} from "@bujhchi/contracts";
import {
  bucketForSelfPracticeFileKind,
  parseCreateSessionRequest,
  parseSelfPracticeUploadRequest,
  SELF_PRACTICE_QUESTION_PAPER_BUCKET,
} from "@bujhchi/contracts";
import type { Json } from "@bujhchi/db";

import { errorResponse, getClientIp, jsonResponse, readJson, requestContext } from "../api/http";
import type { ApiErrorCode } from "../api/errors";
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
import {
  callCreatePaidSession,
  callCreateTrialSession,
  callRecordSelfPracticeMaterial,
  callStartSelfPracticeSetup,
} from "./rpc";
import {
  buildSelfPracticeStoragePath,
  createSelfPracticeSignedUploadUrl,
  selfPracticeObjectExists,
} from "./storage";
import { readSelfPracticeEnabled } from "./release-gate";

const CREATE_LIMIT = 30;
const UPLOAD_LIMIT = 60;
const SETUP_LIMIT = 30;
const READ_LIMIT = 120;
const RATE_WINDOW_MS = 60_000;
// Long enough to read + answer a paper; the app re-fetches the session to refresh.
const QP_READ_URL_TTL_SECONDS = 1800;

function fundingToSessionType(
  funding: "trial" | "paid_pack" | "admin_granted",
): SelfPracticeSessionType {
  return funding === "trial" ? "trial" : "paid";
}

function errorBody(code: ApiErrorCode, message: string, requestId: string): Json {
  return { error: { code, message, request_id: requestId } } as unknown as Json;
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

function unauthorizedResponse(
  reason: "unauthorized" | "forbidden",
  requestId: string,
  rateLimit: RateLimitResult,
): Response {
  return errorResponse(
    reason === "forbidden" ? "FORBIDDEN" : "UNAUTHORIZED",
    reason === "forbidden"
      ? "Only students can manage self-practice sessions."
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

// ---------------------------------------------------------------------------
// POST /api/v1/self-practice/sessions
// ---------------------------------------------------------------------------

export async function handleCreateSession(request: Request): Promise<Response> {
  const context = requestContext(request);
  const rateLimit = checkRateLimit(
    "self-practice:create",
    getClientIp(request),
    CREATE_LIMIT,
    RATE_WINDOW_MS,
  );
  try {
    return await handleCreateSessionRequest(request, context.requestId, rateLimit);
  } catch {
    return errorResponse("INTERNAL_ERROR", "An unexpected error occurred.", 500, context.requestId, rateLimit);
  }
}

function mapCreateRpcError(message: string): { code: ApiErrorCode; message: string; status: number } {
  if (/TRIAL_ALREADY_USED/i.test(message)) {
    return { code: "TRIAL_ALREADY_USED", message: "You have already used your free trial.", status: 409 };
  }
  if (/NO_PAPERS_REMAINING/i.test(message)) {
    return {
      code: "NO_PAPERS_REMAINING",
      message: "You have no papers remaining. Purchase a paper pack to continue.",
      status: 409,
    };
  }
  if (/not authorized/i.test(message)) {
    return { code: "FORBIDDEN", message: "Only students can manage self-practice sessions.", status: 403 };
  }
  return { code: "INTERNAL_ERROR", message: "An unexpected error occurred.", status: 500 };
}

async function handleCreateSessionRequest(
  request: Request,
  requestId: string,
  rateLimit: RateLimitResult,
): Promise<Response> {
  if (!rateLimit.allowed) return rateLimitedResponse(requestId, rateLimit);

  const auth = await requireBearerStudentSession(request);
  if (!auth.ok) return unauthorizedResponse(auth.reason, requestId, rateLimit);

  const rawBody = await readJson(request);
  const parsed = parseCreateSessionRequest(rawBody);
  if (!parsed.success) {
    return errorResponse("VALIDATION_FAILED", "Self-practice session request is invalid.", 400, requestId, rateLimit, parsed.details);
  }

  const service = createServiceSupabaseClient();
  if (!(await readSelfPracticeEnabled(service))) {
    return errorResponse(
      "SELF_PRACTICE_UNAVAILABLE",
      "Self-practice is coming soon.",
      503,
      requestId,
      rateLimit,
    );
  }
  const scope = "POST:/api/v1/self-practice/sessions";
  const requestHash = hashRequestBody(parsed.data);
  const idempotencyKey = getIdempotencyKey(request);
  const idempotency = await beginIdempotentRequest(service, scope, idempotencyKey, requestHash);

  const idempotencyFailure = idempotencyErrorResponse(idempotency, requestId, rateLimit);
  if (idempotencyFailure) return idempotencyFailure;
  if (idempotency.status === "replay") {
    return jsonResponse(idempotency.responseBody, idempotency.responseStatus, requestId, rateLimit);
  }

  const rpcInput = {
    studentId: auth.studentId,
    subject: parsed.data.subject,
    board: parsed.data.board,
    paperType: parsed.data.paper_type,
  };
  // Service client: both create RPCs are service-role only.
  const rpc =
    parsed.data.session_type === "trial"
      ? await callCreateTrialSession(service, rpcInput)
      : await callCreatePaidSession(service, rpcInput);

  if (rpc.error) {
    const mapped = mapCreateRpcError(rpc.error.message);
    const body = errorBody(mapped.code, mapped.message, requestId);
    await finishIdempotentRequest(service, scope, idempotencyKey, "failed", mapped.status, body);
    return jsonResponse(body, mapped.status, requestId, rateLimit);
  }

  const row = rpc.data?.[0];
  if (!row?.session_id) {
    const body = errorBody("INTERNAL_ERROR", "An unexpected error occurred.", requestId);
    await finishIdempotentRequest(service, scope, idempotencyKey, "failed", 500, body);
    return jsonResponse(body, 500, requestId, rateLimit);
  }

  const responseBody: CreateSessionResponse = {
    session_id: row.session_id,
    session_type: parsed.data.session_type,
    papers_remaining_after: row.papers_remaining_after,
    status: "setup",
  };
  await finishIdempotentRequest(
    service,
    scope,
    idempotencyKey,
    "succeeded",
    201,
    responseBody as unknown as Json,
    "self_practice_sessions",
    row.session_id,
  );
  return jsonResponse(responseBody, 201, requestId, rateLimit);
}

// ---------------------------------------------------------------------------
// POST /api/v1/self-practice/sessions/:id/upload-material
// ---------------------------------------------------------------------------

export async function handleUploadMaterial(request: Request, sessionId: string): Promise<Response> {
  const context = requestContext(request);
  const rateLimit = checkRateLimit(
    "self-practice:upload-material",
    getClientIp(request),
    UPLOAD_LIMIT,
    RATE_WINDOW_MS,
  );
  try {
    return await handleUploadMaterialRequest(request, sessionId, context.requestId, rateLimit);
  } catch {
    return errorResponse("INTERNAL_ERROR", "An unexpected error occurred.", 500, context.requestId, rateLimit);
  }
}

function mapRecordRpcError(message: string): { code: ApiErrorCode; message: string; status: number } {
  if (/SESSION_NOT_PENDING/i.test(message)) {
    return {
      code: "SELF_PRACTICE_SESSION_NOT_PENDING",
      message: "This session can no longer accept uploads.",
      status: 409,
    };
  }
  if (/session not found|not authorized|prefix mismatch/i.test(message)) {
    return { code: "FORBIDDEN", message: "You cannot upload to this session.", status: 403 };
  }
  if (/invalid file_kind/i.test(message)) {
    return { code: "VALIDATION_FAILED", message: "file_kind is invalid.", status: 400 };
  }
  return { code: "INTERNAL_ERROR", message: "An unexpected error occurred.", status: 500 };
}

async function handleUploadMaterialRequest(
  request: Request,
  sessionId: string,
  requestId: string,
  rateLimit: RateLimitResult,
): Promise<Response> {
  if (!rateLimit.allowed) return rateLimitedResponse(requestId, rateLimit);

  const auth = await requireBearerStudentSession(request);
  if (!auth.ok) return unauthorizedResponse(auth.reason, requestId, rateLimit);

  const rawBody = await readJson(request);
  const parsed = parseSelfPracticeUploadRequest(rawBody);
  if (!parsed.success) {
    return errorResponse("VALIDATION_FAILED", "Self-practice upload request is invalid.", 400, requestId, rateLimit, parsed.details);
  }

  const service = createServiceSupabaseClient();
  const scope = `POST:/api/v1/self-practice/sessions/${sessionId}/upload-material`;
  const requestHash = hashRequestBody(parsed.data);
  const idempotencyKey = getIdempotencyKey(request);
  const idempotency = await beginIdempotentRequest(service, scope, idempotencyKey, requestHash);

  const idempotencyFailure = idempotencyErrorResponse(idempotency, requestId, rateLimit);
  if (idempotencyFailure) return idempotencyFailure;
  if (idempotency.status === "replay") {
    return jsonResponse(idempotency.responseBody, idempotency.responseStatus, requestId, rateLimit);
  }

  const storagePath = buildSelfPracticeStoragePath({
    studentId: auth.studentId,
    sessionId,
    fileKind: parsed.data.file_kind,
  });

  const rpc = await callRecordSelfPracticeMaterial(auth.supabase, {
    sessionId,
    fileKind: parsed.data.file_kind,
    storagePath,
  });

  if (rpc.error) {
    const mapped = mapRecordRpcError(rpc.error.message);
    const body = errorBody(mapped.code, mapped.message, requestId);
    await finishIdempotentRequest(service, scope, idempotencyKey, "failed", mapped.status, body);
    return jsonResponse(body, mapped.status, requestId, rateLimit);
  }

  const row = rpc.data?.[0];
  if (!row?.storage_path || row.status !== "uploaded") {
    const body = errorBody("INTERNAL_ERROR", "An unexpected error occurred.", requestId);
    await finishIdempotentRequest(service, scope, idempotencyKey, "failed", 500, body);
    return jsonResponse(body, 500, requestId, rateLimit);
  }

  const signedUpload = await createSelfPracticeSignedUploadUrl({
    fileKind: parsed.data.file_kind,
    storagePath: row.storage_path,
  });
  if (!signedUpload.ok) {
    const body = errorBody("STORAGE_UPLOAD_URL_FAILED", "Could not prepare the upload URL. Please retry.", requestId);
    await finishIdempotentRequest(service, scope, idempotencyKey, "failed", 503, body);
    return jsonResponse(body, 503, requestId, rateLimit);
  }

  const responseBody: SelfPracticeUploadResponse = {
    session_id: sessionId,
    file_kind: parsed.data.file_kind,
    storage_path: row.storage_path,
    status: "uploaded",
    upload: {
      bucket: signedUpload.bucket,
      path: signedUpload.path,
      signed_url: signedUpload.signedUrl,
      token: signedUpload.token,
    },
  };
  await finishIdempotentRequest(
    service,
    scope,
    idempotencyKey,
    "succeeded",
    200,
    responseBody as unknown as Json,
    "self_practice_sessions",
    sessionId,
  );
  return jsonResponse(responseBody, 200, requestId, rateLimit);
}

// ---------------------------------------------------------------------------
// POST /api/v1/self-practice/sessions/:id/start-setup
// ---------------------------------------------------------------------------

export async function handleStartSetup(request: Request, sessionId: string): Promise<Response> {
  const context = requestContext(request);
  const rateLimit = checkRateLimit(
    "self-practice:start-setup",
    getClientIp(request),
    SETUP_LIMIT,
    RATE_WINDOW_MS,
  );
  try {
    return await handleStartSetupRequest(request, sessionId, context.requestId, rateLimit);
  } catch {
    return errorResponse("INTERNAL_ERROR", "An unexpected error occurred.", 500, context.requestId, rateLimit);
  }
}

function mapStartSetupRpcError(message: string): { code: ApiErrorCode; message: string; status: number } {
  if (/MATERIALS_INCOMPLETE/i.test(message)) {
    return {
      code: "SELF_PRACTICE_MATERIALS_INCOMPLETE",
      message: "Upload both the question paper and mark scheme before starting setup.",
      status: 409,
    };
  }
  if (/SESSION_NOT_PENDING/i.test(message)) {
    return {
      code: "SELF_PRACTICE_SESSION_NOT_PENDING",
      message: "Setup has already started for this session.",
      status: 409,
    };
  }
  if (/session not found|not authorized/i.test(message)) {
    return { code: "FORBIDDEN", message: "You cannot start setup for this session.", status: 403 };
  }
  return { code: "INTERNAL_ERROR", message: "An unexpected error occurred.", status: 500 };
}

async function handleStartSetupRequest(
  request: Request,
  sessionId: string,
  requestId: string,
  rateLimit: RateLimitResult,
): Promise<Response> {
  if (!rateLimit.allowed) return rateLimitedResponse(requestId, rateLimit);

  const auth = await requireBearerStudentSession(request);
  if (!auth.ok) return unauthorizedResponse(auth.reason, requestId, rateLimit);

  const service = createServiceSupabaseClient();
  const scope = `POST:/api/v1/self-practice/sessions/${sessionId}/start-setup`;
  const idempotencyKey = getIdempotencyKey(request);
  const idempotency = await beginIdempotentRequest(service, scope, idempotencyKey, hashRequestBody({ sessionId }));

  const idempotencyFailure = idempotencyErrorResponse(idempotency, requestId, rateLimit);
  if (idempotencyFailure) return idempotencyFailure;
  if (idempotency.status === "replay") {
    return jsonResponse(idempotency.responseBody, idempotency.responseStatus, requestId, rateLimit);
  }

  // Verify both uploaded objects' bytes are present before enqueueing, so an
  // early trigger does not burn a setup attempt. Read the owned session row
  // (RLS) to learn the recorded paths.
  const sessionRow = await auth.supabase
    .from("self_practice_sessions")
    .select("qp_storage_path, ms_storage_path, setup_status")
    .eq("id", sessionId)
    .maybeSingle();

  if (sessionRow.error) {
    const body = errorBody("INTERNAL_ERROR", "An unexpected error occurred.", requestId);
    await finishIdempotentRequest(service, scope, idempotencyKey, "failed", 500, body);
    return jsonResponse(body, 500, requestId, rateLimit);
  }
  if (!sessionRow.data) {
    const body = errorBody("SELF_PRACTICE_SESSION_NOT_FOUND", "Self-practice session not found.", requestId);
    await finishIdempotentRequest(service, scope, idempotencyKey, "failed", 404, body);
    return jsonResponse(body, 404, requestId, rateLimit);
  }

  const qpPath = sessionRow.data.qp_storage_path;
  const msPath = sessionRow.data.ms_storage_path;
  if (!qpPath || !msPath) {
    const body = errorBody(
      "SELF_PRACTICE_MATERIALS_INCOMPLETE",
      "Upload both the question paper and mark scheme before starting setup.",
      requestId,
    );
    await finishIdempotentRequest(service, scope, idempotencyKey, "failed", 409, body);
    return jsonResponse(body, 409, requestId, rateLimit);
  }

  const [qpExists, msExists] = await Promise.all([
    selfPracticeObjectExists(bucketForSelfPracticeFileKind("question_paper"), qpPath),
    selfPracticeObjectExists(bucketForSelfPracticeFileKind("mark_scheme"), msPath),
  ]);
  if (qpExists === "missing" || msExists === "missing") {
    const body = errorBody(
      "SELF_PRACTICE_MATERIALS_INCOMPLETE",
      "Finish uploading both files before starting setup.",
      requestId,
    );
    await finishIdempotentRequest(service, scope, idempotencyKey, "failed", 409, body);
    return jsonResponse(body, 409, requestId, rateLimit);
  }

  const rpc = await callStartSelfPracticeSetup(auth.supabase, { sessionId });
  if (rpc.error) {
    const mapped = mapStartSetupRpcError(rpc.error.message);
    const body = errorBody(mapped.code, mapped.message, requestId);
    await finishIdempotentRequest(service, scope, idempotencyKey, "failed", mapped.status, body);
    return jsonResponse(body, mapped.status, requestId, rateLimit);
  }

  const responseBody: SelfPracticeStartSetupResponse = { session_id: sessionId, status: "processing" };
  await finishIdempotentRequest(
    service,
    scope,
    idempotencyKey,
    "succeeded",
    202,
    responseBody as unknown as Json,
    "self_practice_sessions",
    sessionId,
  );
  return jsonResponse(responseBody, 202, requestId, rateLimit);
}

// ---------------------------------------------------------------------------
// GET /api/v1/self-practice/sessions/:id
// ---------------------------------------------------------------------------

export async function handleGetSession(request: Request, sessionId: string): Promise<Response> {
  const context = requestContext(request);
  const rateLimit = checkRateLimit(
    "self-practice:get",
    getClientIp(request),
    READ_LIMIT,
    RATE_WINDOW_MS,
  );
  try {
    return await handleGetSessionRequest(request, sessionId, context.requestId, rateLimit);
  } catch {
    return errorResponse("INTERNAL_ERROR", "An unexpected error occurred.", 500, context.requestId, rateLimit);
  }
}

export async function handleListSessions(request: Request): Promise<Response> {
  const context = requestContext(request);
  const rateLimit = checkRateLimit("self-practice:list", getClientIp(request), READ_LIMIT, RATE_WINDOW_MS);
  try {
    if (!rateLimit.allowed) return rateLimitedResponse(context.requestId, rateLimit);
    const auth = await requireBearerStudentSession(request);
    if (!auth.ok) return unauthorizedResponse(auth.reason, context.requestId, rateLimit);

    // RLS scopes this to the caller's own sessions; archived (deleted) papers
    // stay out of the resume list.
    const service = createServiceSupabaseClient();
    const [result, selfPracticeEnabled, student, packs] = await Promise.all([
      auth.supabase
        .from("self_practice_sessions")
        .select("id, funding_type, setup_status, subject, board, paper_code, extracted_questions, created_at")
        .eq("status", "active")
        .order("created_at", { ascending: false })
        .limit(50),
      readSelfPracticeEnabled(service),
      service.from("students").select("has_used_trial").eq("id", auth.studentId).single(),
      service
        .from("paper_packs")
        .select("papers_remaining")
        .eq("student_id", auth.studentId)
        .eq("status", "active")
        .gt("papers_remaining", 0)
        .gt("expires_at", new Date().toISOString()),
    ]);

    if (result.error || student.error || packs.error) {
      return errorResponse("INTERNAL_ERROR", "An unexpected error occurred.", 500, context.requestId, rateLimit);
    }

    const body: SelfPracticeSessionListResponse = {
      self_practice_enabled: selfPracticeEnabled,
      trial_available: !student.data.has_used_trial,
      papers_remaining: (packs.data ?? []).reduce((total, pack) => total + pack.papers_remaining, 0),
      sessions: (result.data ?? []).map((row) => ({
        session_id: row.id,
        session_type: fundingToSessionType(row.funding_type as "trial" | "paid_pack" | "admin_granted"),
        setup_status: row.setup_status as SelfPracticeSessionStatusResponse["setup_status"],
        subject: row.subject ?? null,
        board: row.board ?? null,
        paper_type: row.paper_code ?? null,
        question_count: Array.isArray(row.extracted_questions) ? row.extracted_questions.length : 0,
        created_at: row.created_at as string,
      })),
    };
    return jsonResponse(body, 200, context.requestId, rateLimit);
  } catch {
    return errorResponse("INTERNAL_ERROR", "An unexpected error occurred.", 500, context.requestId, rateLimit);
  }
}

async function handleGetSessionRequest(
  request: Request,
  sessionId: string,
  requestId: string,
  rateLimit: RateLimitResult,
): Promise<Response> {
  if (!rateLimit.allowed) return rateLimitedResponse(requestId, rateLimit);

  const auth = await requireBearerStudentSession(request);
  if (!auth.ok) return unauthorizedResponse(auth.reason, requestId, rateLimit);

  // RLS limits this to the student's own session.
  const result = await auth.supabase
    .from("self_practice_sessions")
    .select("id, funding_type, setup_status, subject, board, paper_code, extracted_questions, qp_storage_path")
    .eq("id", sessionId)
    .maybeSingle();

  if (result.error) {
    return errorResponse("INTERNAL_ERROR", "An unexpected error occurred.", 500, requestId, rateLimit);
  }
  if (!result.data) {
    return errorResponse("SELF_PRACTICE_SESSION_NOT_FOUND", "Self-practice session not found.", 404, requestId, rateLimit);
  }

  const row = result.data;
  const setupStatus = row.setup_status as SelfPracticeSessionStatusResponse["setup_status"];

  // QP-only signed read URL so the app can show the relevant page per question.
  // Minted only after the RLS-scoped select confirms the student owns the row.
  let questionPaperUrl: SelfPracticeSessionStatusResponse["question_paper_url"];
  if (setupStatus === "setup_complete" && row.qp_storage_path) {
    const signed = await createServiceSupabaseClient()
      .storage.from(SELF_PRACTICE_QUESTION_PAPER_BUCKET)
      .createSignedUrl(row.qp_storage_path, QP_READ_URL_TTL_SECONDS);
    if (signed.data?.signedUrl) {
      questionPaperUrl = {
        signed_url: signed.data.signedUrl,
        expires_in_seconds: QP_READ_URL_TTL_SECONDS,
      };
    }
  }

  const responseBody: SelfPracticeSessionStatusResponse = {
    session_id: row.id,
    session_type: fundingToSessionType(row.funding_type as "trial" | "paid_pack" | "admin_granted"),
    setup_status: setupStatus,
    subject: row.subject ?? null,
    board: row.board ?? null,
    paper_type: row.paper_code ?? null,
    ...(setupStatus === "setup_complete"
      ? {
          extracted_questions: (row.extracted_questions ?? []) as unknown as ExtractedSelfPracticeQuestion[],
          ...(questionPaperUrl ? { question_paper_url: questionPaperUrl } : {}),
        }
      : {}),
  };
  return jsonResponse(responseBody, 200, requestId, rateLimit);
}

// ---------------------------------------------------------------------------
// DELETE /api/v1/self-practice/sessions/:id
// ---------------------------------------------------------------------------

export async function handleDeleteSession(request: Request, sessionId: string): Promise<Response> {
  const context = requestContext(request);
  const rateLimit = checkRateLimit(
    "self-practice:delete",
    getClientIp(request),
    SETUP_LIMIT,
    RATE_WINDOW_MS,
  );
  try {
    return await handleDeleteSessionRequest(request, sessionId, context.requestId, rateLimit);
  } catch {
    return errorResponse("INTERNAL_ERROR", "An unexpected error occurred.", 500, context.requestId, rateLimit);
  }
}

async function handleDeleteSessionRequest(
  request: Request,
  sessionId: string,
  requestId: string,
  rateLimit: RateLimitResult,
): Promise<Response> {
  if (!rateLimit.allowed) return rateLimitedResponse(requestId, rateLimit);

  const auth = await requireBearerStudentSession(request);
  if (!auth.ok) return unauthorizedResponse(auth.reason, requestId, rateLimit);

  // RLS-scoped read proves ownership before the service-role write — students
  // have no UPDATE policy on sessions, so the archive itself needs the service
  // client (same pattern as the evidence API).
  const owned = await auth.supabase
    .from("self_practice_sessions")
    .select("id, status")
    .eq("id", sessionId)
    .maybeSingle();
  if (owned.error) {
    return errorResponse("INTERNAL_ERROR", "An unexpected error occurred.", 500, requestId, rateLimit);
  }
  if (!owned.data) {
    return errorResponse("SELF_PRACTICE_SESSION_NOT_FOUND", "Self-practice session not found.", 404, requestId, rateLimit);
  }

  // Soft delete only — grades and uploads remain for audit; naturally idempotent.
  if (owned.data.status === "active") {
    const service = createServiceSupabaseClient();
    const update = await service
      .from("self_practice_sessions")
      .update({ status: "archived" })
      .eq("id", sessionId)
      .eq("student_id", auth.studentId)
      .eq("status", "active");
    if (update.error) {
      return errorResponse("INTERNAL_ERROR", "An unexpected error occurred.", 500, requestId, rateLimit);
    }
  }

  const responseBody: DeleteSessionResponse = { session_id: sessionId, status: "archived" };
  return jsonResponse(responseBody as unknown as Json, 200, requestId, rateLimit);
}
