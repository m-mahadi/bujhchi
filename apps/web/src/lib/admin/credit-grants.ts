import type { Database, Json } from "@bujhchi/db";

import { errorResponse, getClientIp, jsonResponse, readJson, requestContext } from "../api/http";
import {
  beginIdempotentRequest,
  finishIdempotentRequest,
  getIdempotencyKey,
  hashRequestBody,
} from "../api/idempotency";
import type { RateLimitResult } from "../api/rate-limit";
import { checkRateLimit } from "../api/rate-limit";
import { requireBearerAdminSession } from "../api/require-bearer-session";
import { readStepUpSecret, verifyStepUpToken } from "../api/step-up";
import { createServiceSupabaseClient } from "../api/supabase";

// Block 35 — POST /api/v1/admin/credit-grants.
//
// Admin grants credits to a teacher (the beta primary credit path). Gated by an
// admin bearer session + a valid X-Step-Up-Token belonging to the same admin,
// idempotent per admin, and atomic with its audit row (the admin_grant_credits
// RPC). The step-up secret never leaves this process.

const GRANT_LIMIT = 30;
const RATE_WINDOW_MS = 60_000;
const SCOPE_PREFIX = "admin.credit-grants";

export async function handleCreateCreditGrant(request: Request): Promise<Response> {
  const context = requestContext(request);
  const rateLimit = checkRateLimit("admin:credit-grants", getClientIp(request), GRANT_LIMIT, RATE_WINDOW_MS);

  try {
    return await handleCreateCreditGrantRequest(request, context.requestId, rateLimit);
  } catch {
    return errorResponse("INTERNAL_ERROR", "An unexpected error occurred.", 500, context.requestId, rateLimit);
  }
}

async function handleCreateCreditGrantRequest(
  request: Request,
  requestId: string,
  rateLimit: RateLimitResult,
): Promise<Response> {
  if (!rateLimit.allowed) {
    return errorResponse(
      "RATE_LIMIT_EXCEEDED",
      "Too many grant requests. Please try again shortly.",
      429,
      requestId,
      rateLimit,
      undefined,
      { "Retry-After": String(rateLimit.retryAfterSeconds ?? 1) },
    );
  }

  const auth = await requireBearerAdminSession(request);
  if (!auth.ok) {
    return errorResponse(
      auth.reason === "forbidden" ? "FORBIDDEN" : "UNAUTHORIZED",
      auth.reason === "forbidden" ? "Only active admins can grant credits." : "Authentication is required.",
      auth.reason === "forbidden" ? 403 : 401,
      requestId,
      rateLimit,
    );
  }

  const stepUp = verifyStepUp(request, auth.adminUserId);
  if (!stepUp) {
    return errorResponse(
      "STEP_UP_REQUIRED",
      "A valid X-Step-Up-Token is required.",
      401,
      requestId,
      rateLimit,
    );
  }

  const rawBody = await readJson(request);
  const parsed = parseGrantBody(rawBody);
  if (!parsed) {
    return errorResponse(
      "VALIDATION_FAILED",
      "Grant request is invalid.",
      400,
      requestId,
      rateLimit,
    );
  }

  const service = createServiceSupabaseClient();
  const scope = `${SCOPE_PREFIX}:${auth.adminUserId}`;
  const requestHash = hashRequestBody(parsed);
  const idempotencyKey = getIdempotencyKey(request);
  const idempotency = await beginIdempotentRequest(service, scope, idempotencyKey, requestHash);

  const idempotencyFailure = idempotencyErrorResponse(idempotency, requestId, rateLimit);
  if (idempotencyFailure) {
    return idempotencyFailure;
  }
  if (idempotency.status === "replay") {
    return jsonResponse(idempotency.responseBody, idempotency.responseStatus, requestId, rateLimit);
  }

  const rpc = await service.rpc("admin_grant_credits", {
    p_admin_user_id: auth.adminUserId,
    p_teacher_id: parsed.teacher_id,
    p_amount: parsed.amount,
    p_reason: parsed.reason,
  } satisfies Database["public"]["Functions"]["admin_grant_credits"]["Args"]);

  if (rpc.error) {
    const mapped = mapGrantRpcError(rpc.error.code);
    if (mapped) {
      const body = errorBody(mapped.code, mapped.message, requestId);
      await finishIdempotentRequest(service, scope, idempotencyKey, "failed", mapped.status, body);
      return jsonResponse(body, mapped.status, requestId, rateLimit);
    }
    throw rpc.error;
  }

  const row = (rpc.data?.[0] ?? null) as
    | {
        credit_lot_id: string;
        granted_amount: number;
        admin_audit_log_id: string;
        balance_after: number;
      }
    | null;
  if (!row) {
    throw new Error("admin_grant_credits returned no row");
  }

  const responseBody = {
    credit_lot_id: row.credit_lot_id,
    teacher_id: parsed.teacher_id,
    granted_amount: row.granted_amount,
    admin_audit_log_id: row.admin_audit_log_id,
    balance_after: row.balance_after,
  };

  await finishIdempotentRequest(
    service,
    scope,
    idempotencyKey,
    "succeeded",
    201,
    responseBody as unknown as Json,
    "credit_lots",
    row.credit_lot_id,
  );
  return jsonResponse(responseBody, 201, requestId, rateLimit);
}

function verifyStepUp(request: Request, adminUserId: string): boolean {
  const token = request.headers.get("X-Step-Up-Token");
  if (!token) {
    return false;
  }
  const secret = readStepUpSecret();
  if (!secret) {
    return false;
  }
  const result = verifyStepUpToken(token, secret);
  return result.valid && result.adminUserId === adminUserId;
}

function parseGrantBody(
  body: unknown,
): { teacher_id: string; amount: number; reason: string } | null {
  if (!body || typeof body !== "object") {
    return null;
  }
  const teacherId = (body as { teacher_id?: unknown }).teacher_id;
  const amount = (body as { amount?: unknown }).amount;
  const reason = (body as { reason?: unknown }).reason;

  if (typeof teacherId !== "string" || teacherId.trim().length === 0) {
    return null;
  }
  if (typeof amount !== "number" || !Number.isInteger(amount) || amount <= 0) {
    return null;
  }
  if (typeof reason !== "string" || reason.trim().length === 0) {
    return null;
  }
  return { teacher_id: teacherId, amount, reason };
}

function mapGrantRpcError(
  code: string | undefined,
): { code: "TEACHER_NOT_FOUND" | "VALIDATION_FAILED"; message: string; status: number } | null {
  if (code === "P3501") {
    return { code: "TEACHER_NOT_FOUND", message: "Target teacher was not found.", status: 404 };
  }
  if (code === "P3401") {
    return { code: "VALIDATION_FAILED", message: "Grant amount must be positive.", status: 400 };
  }
  return null;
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
