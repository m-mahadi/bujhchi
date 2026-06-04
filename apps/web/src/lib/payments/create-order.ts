import type {
  CreateOrderResponse,
  OrderItemSnapshot,
  TeacherProductType,
} from "@bujhchi/contracts";
import { parseCreateOrderRequest, resolvePriceBookEntry } from "@bujhchi/contracts";
import type { Json } from "@bujhchi/db";

import { errorResponse, getClientIp, jsonResponse, readJson, requestContext } from "../api/http";
import {
  beginIdempotentRequest,
  finishIdempotentRequest,
  getIdempotencyKey,
  hashRequestBody,
} from "../api/idempotency";
import { requireBearerTeacherSession } from "../api/require-bearer-session";
import type { RateLimitResult } from "../api/rate-limit";
import { checkRateLimit } from "../api/rate-limit";
import { createServiceSupabaseClient } from "../api/supabase";

const CREATE_LIMIT = 30;
const RATE_WINDOW_MS = 60_000;
// Idempotency is scoped PER TEACHER. The request hash only covers {product_type}
// (5 possible values), so a global scope would let two teachers using the same
// Idempotency-Key string collide — the second would receive the first teacher's
// order_id. Binding the scope to the authenticated teacher prevents cross-tenant
// replay while preserving same-teacher idempotency.
const SCOPE_PREFIX = "payments.orders.create";
// Teacher checkout window: an order can initiate checkout for 30 minutes.
const ORDER_TTL_MS = 30 * 60_000;

export async function handleCreateOrder(request: Request): Promise<Response> {
  const context = requestContext(request);
  const rateLimit = checkRateLimit("payments:orders:create", getClientIp(request), CREATE_LIMIT, RATE_WINDOW_MS);

  try {
    return await handleCreateOrderRequest(request, context.requestId, rateLimit);
  } catch {
    return errorResponse("INTERNAL_ERROR", "An unexpected error occurred.", 500, context.requestId, rateLimit);
  }
}

async function handleCreateOrderRequest(
  request: Request,
  requestId: string,
  rateLimit: RateLimitResult,
): Promise<Response> {
  if (!rateLimit.allowed) {
    return errorResponse(
      "RATE_LIMIT_EXCEEDED",
      "Too many order requests. Please try again shortly.",
      429,
      requestId,
      rateLimit,
      undefined,
      { "Retry-After": String(rateLimit.retryAfterSeconds ?? 1) },
    );
  }

  const auth = await requireBearerTeacherSession(request, ["teacher"]);
  if (!auth.ok) {
    return errorResponse(
      auth.reason === "forbidden" ? "FORBIDDEN" : "UNAUTHORIZED",
      auth.reason === "forbidden" ? "Only teachers can create orders." : "Authentication is required.",
      auth.reason === "forbidden" ? 403 : 401,
      requestId,
      rateLimit,
    );
  }

  const rawBody = await readJson(request);
  const parsed = parseCreateOrderRequest(rawBody);
  if (!parsed.success) {
    return errorResponse(
      "VALIDATION_FAILED",
      "Order request is invalid.",
      400,
      requestId,
      rateLimit,
      parsed.details,
    );
  }

  // Server resolves the price; the client can never set the amount.
  const resolved = resolvePriceBookEntry(parsed.data.product_type);
  if (!resolved) {
    return errorResponse(
      "INVALID_PRODUCT_TYPE",
      "Unknown product type.",
      400,
      requestId,
      rateLimit,
    );
  }

  const service = createServiceSupabaseClient();
  const scope = `${SCOPE_PREFIX}:${auth.teacherId}`;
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

  const teacher = await service
    .from("teachers")
    .select("email, full_name")
    .eq("id", auth.teacherId)
    .maybeSingle();
  if (teacher.error) {
    throw teacher.error;
  }

  const { entry, version } = resolved;
  const productType = entry.product_type as TeacherProductType;
  const snapshot: OrderItemSnapshot = {
    price_book_version: version,
    product_type: productType,
    purchase_type: entry.purchase_type,
    list_price_paisa: entry.list_price_paisa,
    discount_amount_paisa: 0,
    net_price_paisa: entry.list_price_paisa,
    granted_credits: entry.granted_credits,
    validity_days: entry.validity_days,
    channel: "web",
  };
  const expiresAt = new Date(Date.now() + ORDER_TTL_MS).toISOString();

  const inserted = await service
    .from("purchase_orders")
    .insert({
      beneficiary_auth_user_id: auth.userId,
      beneficiary_type: "teacher",
      teacher_id: auth.teacherId,
      purchase_type: entry.purchase_type,
      item_snapshot: snapshot as unknown as Json,
      amount_paisa: entry.list_price_paisa,
      currency: "BDT",
      status: "pending",
      expires_at: expiresAt,
      payer_email: teacher.data?.email ?? null,
      payer_name: teacher.data?.full_name ?? null,
    })
    .select("id, expires_at")
    .single();

  if (inserted.error || !inserted.data) {
    const body = errorBody("INTERNAL_ERROR", "Could not create the order.", requestId);
    await finishIdempotentRequest(service, scope, idempotencyKey, "failed", 500, body);
    return jsonResponse(body, 500, requestId, rateLimit);
  }

  const responseBody: CreateOrderResponse = {
    order_id: inserted.data.id,
    product_type: productType,
    amount_paisa: entry.list_price_paisa,
    currency: "BDT",
    price_book_version: version,
    granted_credits: entry.granted_credits,
    validity_days: entry.validity_days,
    validity_window_days: entry.validity_days,
    discount_code: null,
    discount_amount_paisa: 0,
    channel: "web",
    status: "pending",
    expires_at: inserted.data.expires_at ?? expiresAt,
  };

  await finishIdempotentRequest(
    service,
    scope,
    idempotencyKey,
    "succeeded",
    201,
    responseBody as unknown as Json,
    "purchase_orders",
    inserted.data.id,
  );
  return jsonResponse(responseBody, 201, requestId, rateLimit);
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
