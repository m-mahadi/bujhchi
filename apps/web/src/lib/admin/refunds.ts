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

// Block 35 — POST /api/v1/admin/refunds.
//
// Admin refunds a paid order: revoke the benefit via a clawback (never
// delete/zero history), record a payment_refunds row, and write the audit — all
// atomic in the admin_refund_order RPC. Same admin + step-up gate as the grant
// endpoint, idempotent per admin.

const REFUND_LIMIT = 30;
const RATE_WINDOW_MS = 60_000;
const SCOPE_PREFIX = "admin.refunds";

export async function handleCreateRefund(request: Request): Promise<Response> {
  const context = requestContext(request);
  const rateLimit = checkRateLimit("admin:refunds", getClientIp(request), REFUND_LIMIT, RATE_WINDOW_MS);

  try {
    return await handleCreateRefundRequest(request, context.requestId, rateLimit);
  } catch {
    return errorResponse("INTERNAL_ERROR", "An unexpected error occurred.", 500, context.requestId, rateLimit);
  }
}

async function handleCreateRefundRequest(
  request: Request,
  requestId: string,
  rateLimit: RateLimitResult,
): Promise<Response> {
  if (!rateLimit.allowed) {
    return errorResponse(
      "RATE_LIMIT_EXCEEDED",
      "Too many refund requests. Please try again shortly.",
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
      auth.reason === "forbidden" ? "Only active admins can refund orders." : "Authentication is required.",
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
  const parsed = parseRefundBody(rawBody);
  if (!parsed) {
    return errorResponse(
      "VALIDATION_FAILED",
      "Refund request is invalid.",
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

  const rpc = await service.rpc("admin_refund_order", {
    p_admin_user_id: auth.adminUserId,
    p_purchase_order_id: parsed.purchase_order_id,
    p_reason: parsed.reason,
  } satisfies Database["public"]["Functions"]["admin_refund_order"]["Args"]);

  if (rpc.error) {
    const mapped = mapRefundRpcError(rpc.error.code);
    if (mapped) {
      const body = errorBody(mapped.code, mapped.message, requestId);
      await finishIdempotentRequest(service, scope, idempotencyKey, "failed", mapped.status, body);
      return jsonResponse(body, mapped.status, requestId, rateLimit);
    }
    throw rpc.error;
  }

  const row = (rpc.data?.[0] ?? null) as
    | {
        refund_id: string;
        clawback_amount: number;
        admin_audit_log_id: string;
        balance_before: number;
        balance_after: number;
      }
    | null;
  if (!row) {
    throw new Error("admin_refund_order returned no row");
  }

  const responseBody = {
    refund_id: row.refund_id,
    purchase_order_id: parsed.purchase_order_id,
    clawback_amount: row.clawback_amount,
    admin_audit_log_id: row.admin_audit_log_id,
    balance_before: row.balance_before,
    balance_after: row.balance_after,
  };

  await finishIdempotentRequest(
    service,
    scope,
    idempotencyKey,
    "succeeded",
    201,
    responseBody as unknown as Json,
    "payment_refunds",
    row.refund_id,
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

function parseRefundBody(
  body: unknown,
): { purchase_order_id: string; reason: string } | null {
  if (!body || typeof body !== "object") {
    return null;
  }
  const orderId = (body as { purchase_order_id?: unknown }).purchase_order_id;
  const reason = (body as { reason?: unknown }).reason;

  if (typeof orderId !== "string" || orderId.trim().length === 0) {
    return null;
  }
  if (typeof reason !== "string" || reason.trim().length === 0) {
    return null;
  }
  return { purchase_order_id: orderId, reason };
}

function mapRefundRpcError(
  code: string | undefined,
): { code: "ORDER_NOT_FOUND" | "ORDER_NOT_REFUNDABLE"; message: string; status: number } | null {
  if (code === "P3502") {
    return { code: "ORDER_NOT_FOUND", message: "Order was not found.", status: 404 };
  }
  if (code === "P3503") {
    return { code: "ORDER_NOT_REFUNDABLE", message: "This order cannot be refunded.", status: 409 };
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
