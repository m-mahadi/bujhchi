import type {
  CreateAssignmentRequest,
  CreateAssignmentResponse,
  UploadMaterialResponse,
} from "@bujhchi/contracts";
import {
  parseCreateAssignmentRequest,
  parseUploadMaterialRequest,
} from "@bujhchi/contracts";
import type { Json } from "@bujhchi/db";

import { errorResponse, getClientIp, jsonResponse, readJson, requestContext } from "../api/http";
import {
  beginIdempotentRequest,
  finishIdempotentRequest,
  getIdempotencyKey,
  hashRequestBody,
} from "../api/idempotency";
import { requireBearerTeacherSession } from "../api/require-bearer-session";
import { createServiceSupabaseClient } from "../api/supabase";
import type { RateLimitResult } from "../api/rate-limit";
import { checkRateLimit } from "../api/rate-limit";
import { callTeacherCreateAssignment } from "./create-assignment-rpc";
import { callTeacherRecordAssignmentMaterial } from "./record-material-rpc";
import {
  buildAssignmentMaterialStoragePath,
  createAssignmentMaterialSignedUploadUrl,
} from "./storage";

const CREATE_LIMIT = 30;
const UPLOAD_LIMIT = 60;
const RATE_WINDOW_MS = 60_000;

export async function handleCreateAssignment(request: Request): Promise<Response> {
  const context = requestContext(request);
  const rateLimit = checkRateLimit(
    "assignments:create",
    getClientIp(request),
    CREATE_LIMIT,
    RATE_WINDOW_MS,
  );

  try {
    return await handleCreateAssignmentRequest(request, context.requestId, rateLimit);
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

export async function handleUploadMaterial(
  request: Request,
  assignmentId: string,
): Promise<Response> {
  const context = requestContext(request);
  const rateLimit = checkRateLimit(
    "assignments:upload-material",
    getClientIp(request),
    UPLOAD_LIMIT,
    RATE_WINDOW_MS,
  );

  try {
    return await handleUploadMaterialRequest(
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

async function handleCreateAssignmentRequest(
  request: Request,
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

  const rawBody = await readJson(request);
  const parsed = parseCreateAssignmentRequest(rawBody);
  if (!parsed.success) {
    return errorResponse(
      "VALIDATION_FAILED",
      "Assignment request is invalid.",
      400,
      requestId,
      rateLimit,
      parsed.details,
    );
  }

  const service = createServiceSupabaseClient();
  const scope = "POST:/api/v1/assignments";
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

  const rpc = await callTeacherCreateAssignment(auth.supabase, parsed.data);
  if (rpc.error) {
    const mapped = mapAssignmentRpcError(rpc.error.message);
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
  if (!row?.assignment_id || !row.title || row.status !== "draft") {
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

  const body: CreateAssignmentResponse = {
    assignment_id: row.assignment_id,
    title: row.title,
    status: "draft",
  };

  await finishIdempotentRequest(
    service,
    scope,
    idempotencyKey,
    "succeeded",
    201,
    body as unknown as Json,
    "assignments",
    row.assignment_id,
  );

  return jsonResponse(body, 201, requestId, rateLimit);
}

async function handleUploadMaterialRequest(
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

  const rawBody = await readJson(request);
  const parsed = parseUploadMaterialRequest(rawBody);
  if (!parsed.success) {
    return errorResponse(
      "VALIDATION_FAILED",
      "Assignment upload request is invalid.",
      400,
      requestId,
      rateLimit,
      parsed.details,
    );
  }

  if (parsed.data.assignment_id !== assignmentId) {
    return errorResponse(
      "VALIDATION_FAILED",
      "Assignment upload request is invalid.",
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
  const scope = `POST:/api/v1/assignments/${assignmentId}/upload-material`;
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

  const storagePath = buildAssignmentMaterialStoragePath({
    teacherId: auth.teacherId,
    assignmentId,
    fileKind: parsed.data.file_kind,
  });

  const rpc = await callTeacherRecordAssignmentMaterial(auth.supabase, {
    assignmentId,
    fileKind: parsed.data.file_kind,
    storagePath,
  });

  if (rpc.error) {
    const mapped = mapAssignmentRpcError(rpc.error.message);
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
  if (!row?.assignment_id || !row.storage_path || row.status !== "uploaded") {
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

  const signedUpload = await createAssignmentMaterialSignedUploadUrl({
    fileKind: parsed.data.file_kind,
    storagePath: row.storage_path,
  });

  if (!signedUpload.ok) {
    const body = {
      error: {
        code: "STORAGE_UPLOAD_URL_FAILED",
        message: "Could not prepare the upload URL. Please retry.",
        request_id: requestId,
      },
    };
    await finishIdempotentRequest(
      service,
      scope,
      idempotencyKey,
      "failed",
      503,
      body,
    );
    return jsonResponse(body, 503, requestId, rateLimit);
  }

  const body: UploadMaterialResponse = {
    assignment_id: row.assignment_id,
    file_kind: row.file_kind,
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

function mapAssignmentRpcError(message: string): { code: string; message: string; status: number } {
  if (/teacher plan is not active|not authorized/i.test(message)) {
    return {
      code: "FORBIDDEN",
      message: "Only teachers with an active plan can manage assignments.",
      status: 403,
    };
  }

  if (/assignment not found|prefix mismatch/i.test(message)) {
    return {
      code: "ASSIGNMENT_NOT_FOUND",
      message: "Assignment was not found.",
      status: 404,
    };
  }

  if (/invalid file_kind/i.test(message)) {
    return {
      code: "VALIDATION_FAILED",
      message: "Assignment upload request is invalid.",
      status: 400,
    };
  }

  return {
    code: "INTERNAL_ERROR",
    message: "An unexpected error occurred.",
    status: 500,
  };
}
