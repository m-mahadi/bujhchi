import type {
  CreateOrderResponse,
  OrderItemSnapshot,
  PayerType,
  ProductType,
} from "@bujhchi/contracts";
import {
  parseCreateOrderRequest,
  productBeneficiaryRole,
  resolvePriceBookEntry,
} from "@bujhchi/contracts";
import type { Database, Json } from "@bujhchi/db";

import { errorResponse, getClientIp, jsonResponse, readJson, requestContext } from "../api/http";
import {
  beginIdempotentRequest,
  finishIdempotentRequest,
  getIdempotencyKey,
  hashRequestBody,
} from "../api/idempotency";
import {
  requireBearerStudentSession,
  requireBearerTeacherSession,
} from "../api/require-bearer-session";
import type { RateLimitResult } from "../api/rate-limit";
import { checkRateLimit } from "../api/rate-limit";
import { createServiceSupabaseClient } from "../api/supabase";

const CREATE_LIMIT = 30;
const RATE_WINDOW_MS = 60_000;
// Idempotency is scoped PER CALLER (teacher id or student id). The request hash
// only covers {product_type, payer_type}, so a global scope would let two callers
// using the same Idempotency-Key string collide. Binding the scope to the
// authenticated caller prevents cross-tenant replay while preserving
// same-caller idempotency.
const SCOPE_PREFIX = "payments.orders.create";
// Checkout window: an order can initiate checkout for 30 minutes.
const ORDER_TTL_MS = 30 * 60_000;

type ActiveCaller =
  | { role: "teacher"; userId: string; teacherId: string }
  | { role: "student"; userId: string; studentId: string };

export async function handleCreateOrder(request: Request): Promise<Response> {
  const context = requestContext(request);
  const rateLimit = checkRateLimit("payments:orders:create", getClientIp(request), CREATE_LIMIT, RATE_WINDOW_MS);

  try {
    return await handleCreateOrderRequest(request, context.requestId, rateLimit);
  } catch {
    return errorResponse("INTERNAL_ERROR", "An unexpected error occurred.", 500, context.requestId, rateLimit);
  }
}

// Resolve an active teacher OR active student bearer session. Either role may
// create orders (the product role gate decides which products each may buy).
async function resolveActiveCaller(request: Request): Promise<ActiveCaller | null> {
  const teacher = await requireBearerTeacherSession(request, ["teacher"]);
  if (teacher.ok) {
    return { role: "teacher", userId: teacher.userId, teacherId: teacher.teacherId };
  }
  const student = await requireBearerStudentSession(request);
  if (student.ok) {
    return { role: "student", userId: student.userId, studentId: student.studentId };
  }
  return null;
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

  const caller = await resolveActiveCaller(request);
  if (!caller) {
    return errorResponse(
      "UNAUTHORIZED",
      "Authentication is required.",
      401,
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

  // Role gate: a caller may only buy products that belong to their role.
  const requiredRole = productBeneficiaryRole(resolved.entry.purchase_type);
  if (requiredRole !== caller.role) {
    return errorResponse(
      "PRODUCT_ROLE_FORBIDDEN",
      "You cannot purchase this product.",
      403,
      requestId,
      rateLimit,
    );
  }

  const service = createServiceSupabaseClient();
  const callerScopeId = caller.role === "teacher" ? caller.teacherId : caller.studentId;
  const scope = `${SCOPE_PREFIX}:${callerScopeId}`;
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

  const { entry, version } = resolved;
  const productType = entry.product_type as ProductType;
  const expiresAt = new Date(Date.now() + ORDER_TTL_MS).toISOString();

  type PurchaseOrderInsert = Database["public"]["Tables"]["purchase_orders"]["Insert"];
  let snapshot: OrderItemSnapshot;
  let orderRow: PurchaseOrderInsert;

  if (caller.role === "student") {
    const student = await service
      .from("students")
      .select("email, full_name")
      .eq("id", caller.studentId)
      .maybeSingle();
    if (student.error) {
      throw student.error;
    }
    // External payer is recorded in the snapshot but never changes the
    // beneficiary: the student remains the beneficiary and the payer fields
    // carry the student profile in Block 41.
    const payerType: PayerType = parsed.data.payer_type ?? "self";
    // Money-at-risk invariant: a student paper-pack price-book entry MUST carry a
    // positive integer papers_total and a positive validity_days. If a future
    // entry omits/zeroes either, an order with papers_total=0 could be paid and
    // then fail webhook fulfillment (P3301 rollback -> captured money, no pack).
    // Fail fast BEFORE any order row or payment exists — this is a server/config
    // invariant violation, not caller fault → 500 INTERNAL_ERROR.
    const papersTotal = entry.papers_total;
    if (
      typeof papersTotal !== "number" ||
      !Number.isInteger(papersTotal) ||
      papersTotal <= 0 ||
      typeof entry.validity_days !== "number" ||
      entry.validity_days <= 0
    ) {
      const body = errorBody(
        "INTERNAL_ERROR",
        "Could not create the order.",
        requestId,
      );
      await finishIdempotentRequest(service, scope, idempotencyKey, "failed", 500, body);
      return jsonResponse(body, 500, requestId, rateLimit);
    }
    snapshot = {
      price_book_version: version,
      product_type: productType,
      purchase_type: entry.purchase_type,
      list_price_paisa: entry.list_price_paisa,
      discount_amount_paisa: 0,
      net_price_paisa: entry.list_price_paisa,
      granted_credits: 0,
      validity_days: entry.validity_days,
      papers_total: papersTotal,
      payer_type: payerType,
      channel: "web",
    };
    orderRow = {
      beneficiary_auth_user_id: caller.userId,
      beneficiary_type: "student",
      student_id: caller.studentId,
      purchase_type: entry.purchase_type,
      item_snapshot: snapshot as unknown as Json,
      amount_paisa: entry.list_price_paisa,
      currency: "BDT",
      status: "pending",
      expires_at: expiresAt,
      payer_email: student.data?.email ?? null,
      payer_name: student.data?.full_name ?? null,
    };
  } else {
    const teacher = await service
      .from("teachers")
      .select("email, full_name")
      .eq("id", caller.teacherId)
      .maybeSingle();
    if (teacher.error) {
      throw teacher.error;
    }
    snapshot = {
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
    orderRow = {
      beneficiary_auth_user_id: caller.userId,
      beneficiary_type: "teacher",
      teacher_id: caller.teacherId,
      purchase_type: entry.purchase_type,
      item_snapshot: snapshot as unknown as Json,
      amount_paisa: entry.list_price_paisa,
      currency: "BDT",
      status: "pending",
      expires_at: expiresAt,
      payer_email: teacher.data?.email ?? null,
      payer_name: teacher.data?.full_name ?? null,
    };
  }

  const inserted = await service
    .from("purchase_orders")
    .insert(orderRow)
    .select("id, expires_at")
    .single();

  if (inserted.error || !inserted.data) {
    const body = errorBody("INTERNAL_ERROR", "Could not create the order.", requestId);
    await finishIdempotentRequest(service, scope, idempotencyKey, "failed", 500, body);
    return jsonResponse(body, 500, requestId, rateLimit);
  }

  const papersTotal = caller.role === "student" ? entry.papers_total ?? null : null;
  const grantedCredits = caller.role === "student" ? 0 : entry.granted_credits;

  const responseBody: CreateOrderResponse = {
    order_id: inserted.data.id,
    product_type: productType,
    amount_paisa: entry.list_price_paisa,
    currency: "BDT",
    price_book_version: version,
    granted_credits: grantedCredits,
    papers_total: papersTotal,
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
