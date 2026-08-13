import type {
  CreateBatchRequest,
  CreateBatchResponse,
  RegenerateJoinCodeResponse,
} from "@bujhchi/contracts";
import { parseCreateBatchRequest } from "@bujhchi/contracts";
import type { Database, Json } from "@bujhchi/db";
import type { SupabaseClient } from "@supabase/supabase-js";

import { errorResponse, jsonResponse, readJson, requestContext } from "../api/http";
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
import { getClientIp } from "../api/http";
import { generateJoinCode, isValidJoinCode } from "./join-code";
import { callTeacherRotateBatchJoinCode } from "./rotate-join-code-rpc";

type Client = SupabaseClient<Database>;

const CREATE_LIMIT = 30;
const REGENERATE_LIMIT = 20;
const RATE_WINDOW_MS = 60_000;
const MAX_JOIN_CODE_ATTEMPTS = 10;

export async function handleCreateBatch(request: Request): Promise<Response> {
  const context = requestContext(request);
  const rateLimit = checkRateLimit(
    "batches:create",
    getClientIp(request),
    CREATE_LIMIT,
    RATE_WINDOW_MS,
  );

  try {
    return await handleCreateBatchRequest(request, context.requestId, rateLimit);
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

export async function handleRegenerateJoinCode(
  request: Request,
  batchId: string,
): Promise<Response> {
  const context = requestContext(request);
  const rateLimit = checkRateLimit(
    "batches:regenerate",
    getClientIp(request),
    REGENERATE_LIMIT,
    RATE_WINDOW_MS,
  );

  try {
    return await handleRegenerateJoinCodeRequest(request, batchId, context.requestId, rateLimit);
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

async function handleCreateBatchRequest(
  request: Request,
  requestId: string,
  rateLimit: RateLimitResult,
): Promise<Response> {
  if (!rateLimit.allowed) {
    return errorResponse(
      "RATE_LIMIT_EXCEEDED",
      "Too many batch requests. Please try again shortly.",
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
        ? "Only teachers with an active plan can manage batches."
        : "Authentication is required.",
      auth.reason === "forbidden" ? 403 : 401,
      requestId,
      rateLimit,
    );
  }

  const rawBody = await readJson(request);
  const parsed = parseCreateBatchRequest(rawBody);
  if (!parsed.success) {
    return errorResponse(
      "VALIDATION_FAILED",
      "Batch request is invalid.",
      400,
      requestId,
      rateLimit,
      parsed.details,
    );
  }

  const service = createServiceSupabaseClient();
  const scope = "POST:/api/v1/batches";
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

  const created = await createBatchRow(auth.supabase, auth.teacherId, parsed.data);
  if (!created.ok) {
    const body = {
      error: {
        code: created.code,
        message: created.message,
        request_id: requestId,
      },
    };
    await finishIdempotentRequest(
      service,
      scope,
      idempotencyKey,
      "failed",
      created.status,
      body,
    );
    return jsonResponse(body, created.status, requestId, rateLimit);
  }

  const body: CreateBatchResponse = {
    batch_id: created.batch.id,
    join_code: created.batch.join_code,
    name: created.batch.name,
    subject: created.batch.subject,
    description: created.batch.description,
  };

  await finishIdempotentRequest(
    service,
    scope,
    idempotencyKey,
    "succeeded",
    201,
    body as unknown as Json,
    "batches",
    created.batch.id,
  );

  return jsonResponse(body, 201, requestId, rateLimit);
}

async function handleRegenerateJoinCodeRequest(
  request: Request,
  batchId: string,
  requestId: string,
  rateLimit: RateLimitResult,
): Promise<Response> {
  if (!rateLimit.allowed) {
    return errorResponse(
      "RATE_LIMIT_EXCEEDED",
      "Too many batch requests. Please try again shortly.",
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
        ? "Only teachers with an active plan can manage batches."
        : "Authentication is required.",
      auth.reason === "forbidden" ? 403 : 401,
      requestId,
      rateLimit,
    );
  }

  const service = createServiceSupabaseClient();
  const scope = `POST:/api/v1/batches/${batchId}/regenerate-join-code`;
  const requestHash = hashRequestBody({});
  const idempotencyKey = getIdempotencyKey(request);
  const idempotency = await beginIdempotentRequest(service, scope, idempotencyKey, requestHash);

  const idempotencyFailure = idempotencyErrorResponse(idempotency, requestId, rateLimit);
  if (idempotencyFailure) {
    return idempotencyFailure;
  }

  if (idempotency.status === "replay") {
    return jsonResponse(idempotency.responseBody, idempotency.responseStatus, requestId, rateLimit);
  }

  const rpc = await callTeacherRotateBatchJoinCode(auth.supabase, batchId);

  if (rpc.error) {
    const mapped = mapRpcError(rpc.error.message);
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
  if (!row?.batch_id || !row.join_code || !row.join_code_rotated_at) {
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

  const body: RegenerateJoinCodeResponse = {
    batch_id: row.batch_id,
    join_code: row.join_code,
    join_code_rotated_at: row.join_code_rotated_at,
    rejected_enrollment_count: Number(row.rejected_enrollment_count ?? 0),
  };

  await finishIdempotentRequest(
    service,
    scope,
    idempotencyKey,
    "succeeded",
    200,
    body as unknown as Json,
    "batches",
    row.batch_id,
  );

  return jsonResponse(body, 200, requestId, rateLimit);
}

export type CreateBatchRowResult =
  | {
      ok: true;
      batch: {
        id: string;
        join_code: string;
        name: string;
        subject: string;
        description: string | null;
      };
    }
  | { ok: false; code: string; message: string; status: number };

export async function createBatchRow(
  client: Client,
  teacherId: string,
  input: CreateBatchRequest,
): Promise<CreateBatchRowResult> {
  for (let attempt = 0; attempt < MAX_JOIN_CODE_ATTEMPTS; attempt += 1) {
    const joinCode = generateJoinCode();
    if (!isValidJoinCode(joinCode)) {
      continue;
    }

    const insert = await client
      .from("batches")
      .insert({
        teacher_id: teacherId,
        name: input.name,
        subject: input.subject,
        description: input.description ?? null,
        join_code: joinCode,
        status: "active",
      })
      .select("id, join_code, name, subject, description")
      .single();

    if (!insert.error && insert.data) {
      return { ok: true, batch: insert.data };
    }

    if (insert.error?.code === "42501") {
      return {
        ok: false,
        code: "FORBIDDEN",
        message: "Only teachers with an active plan can manage batches.",
        status: 403,
      };
    }

    if (insert.error?.code !== "23505") {
      throw insert.error ?? new Error("batch insert failed");
    }
  }

  return {
    ok: false,
    code: "JOIN_CODE_GENERATION_FAILED",
    message: "Could not allocate a join code. Please retry.",
    status: 503,
  };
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

function mapRpcError(message: string): { code: string; message: string; status: number } {
  if (/teacher plan is not active/i.test(message)) {
    return {
      code: "FORBIDDEN",
      message: "Only teachers with an active plan can manage batches.",
      status: 403,
    };
  }

  if (/not authorized/i.test(message)) {
    return {
      code: "FORBIDDEN",
      message: "Only teachers with an active plan can manage batches.",
      status: 403,
    };
  }

  if (/batch not found/i.test(message)) {
    return {
      code: "BATCH_NOT_FOUND",
      message: "Batch was not found.",
      status: 404,
    };
  }

  if (/could not generate unique join code/i.test(message)) {
    return {
      code: "JOIN_CODE_GENERATION_FAILED",
      message: "Could not allocate a join code. Please retry.",
      status: 503,
    };
  }

  return {
    code: "INTERNAL_ERROR",
    message: "An unexpected error occurred.",
    status: 500,
  };
}
