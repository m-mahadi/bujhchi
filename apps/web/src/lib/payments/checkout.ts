import type { CheckoutInitiatedResponse, OrderItemSnapshot } from "@bujhchi/contracts";
import { resolvePriceBookEntry } from "@bujhchi/contracts";
import type { Database, Json } from "@bujhchi/db";
import type { SslcommerzGateway, SslcommerzSessionRequest } from "@bujhchi/integrations";
import { getSslcommerzGateway } from "@bujhchi/integrations";
import type { SupabaseClient } from "@supabase/supabase-js";

import { errorResponse, getClientIp, jsonResponse, requestContext } from "../api/http";
import {
  requireBearerStudentSession,
  requireBearerTeacherSession,
} from "../api/require-bearer-session";
import type { RateLimitResult } from "../api/rate-limit";
import { checkRateLimit } from "../api/rate-limit";
import { createServiceSupabaseClient } from "../api/supabase";

type Client = SupabaseClient<Database>;

const CHECKOUT_LIMIT = 30;
const RATE_WINDOW_MS = 60_000;

type ActiveCaller =
  | { role: "teacher"; teacherId: string }
  | { role: "student"; studentId: string };

// Resolve an active teacher OR active student bearer session for checkout.
async function resolveActiveCaller(request: Request): Promise<ActiveCaller | null> {
  const teacher = await requireBearerTeacherSession(request, ["teacher"]);
  if (teacher.ok) {
    return { role: "teacher", teacherId: teacher.teacherId };
  }
  const student = await requireBearerStudentSession(request);
  if (student.ok) {
    return { role: "student", studentId: student.studentId };
  }
  return null;
}

function appBaseUrl(): string {
  return (
    process.env.APP_BASE_URL ??
    process.env.NEXT_PUBLIC_APP_URL ??
    "http://localhost:3000"
  ).replace(/\/+$/, "");
}

export async function handleCreateCheckoutSession(
  request: Request,
  orderId: string,
): Promise<Response> {
  const context = requestContext(request);
  const rateLimit = checkRateLimit(
    "payments:checkout",
    getClientIp(request),
    CHECKOUT_LIMIT,
    RATE_WINDOW_MS,
  );

  try {
    return await handleCheckoutRequest(request, orderId, context.requestId, rateLimit);
  } catch {
    return errorResponse("INTERNAL_ERROR", "An unexpected error occurred.", 500, context.requestId, rateLimit);
  }
}

async function handleCheckoutRequest(
  request: Request,
  orderId: string,
  requestId: string,
  rateLimit: RateLimitResult,
): Promise<Response> {
  if (!rateLimit.allowed) {
    return errorResponse(
      "RATE_LIMIT_EXCEEDED",
      "Too many checkout requests. Please try again shortly.",
      429,
      requestId,
      rateLimit,
      undefined,
      { "Retry-After": String(rateLimit.retryAfterSeconds ?? 1) },
    );
  }

  // Either an active teacher or an active student may check out their own order.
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

  const service = createServiceSupabaseClient();
  const order = await service
    .from("purchase_orders")
    .select("id, teacher_id, student_id, status, expires_at, amount_paisa, item_snapshot")
    .eq("id", orderId)
    .maybeSingle();
  if (order.error) {
    throw order.error;
  }
  if (!order.data) {
    return errorResponse("ORDER_NOT_FOUND", "Order not found.", 404, requestId, rateLimit);
  }
  // Ownership: an order is only checkout-able by the teacher/student who owns it.
  const owns =
    caller.role === "teacher"
      ? order.data.teacher_id === caller.teacherId
      : order.data.student_id === caller.studentId;
  if (!owns) {
    return errorResponse("ORDER_FORBIDDEN", "You do not own this order.", 403, requestId, rateLimit);
  }
  const isExpired = order.data.expires_at != null && new Date(order.data.expires_at).getTime() <= Date.now();
  if (order.data.status !== "pending" || isExpired) {
    return errorResponse(
      "ORDER_NOT_CHECKOUTABLE",
      "This order can no longer be checked out.",
      409,
      requestId,
      rateLimit,
    );
  }

  // Gateway customer fields come from the owning caller's profile.
  let customer: { name: string; email: string; phone: string };
  if (caller.role === "student") {
    const student = await service
      .from("students")
      .select("email, full_name, phone")
      .eq("id", caller.studentId)
      .maybeSingle();
    if (student.error) {
      throw student.error;
    }
    customer = {
      name: student.data?.full_name ?? "Bujhchi Student",
      email: student.data?.email ?? "student@bujhchi.app",
      phone: student.data?.phone ?? "01700000000",
    };
  } else {
    const teacher = await service
      .from("teachers")
      .select("email, full_name, phone")
      .eq("id", caller.teacherId)
      .maybeSingle();
    if (teacher.error) {
      throw teacher.error;
    }
    customer = {
      name: teacher.data?.full_name ?? "Bujhchi Teacher",
      email: teacher.data?.email ?? "teacher@bujhchi.app",
      phone: teacher.data?.phone ?? "01700000000",
    };
  }

  const result = await initiateCheckoutSession({
    service,
    gateway: getSslcommerzGateway(),
    order: {
      id: order.data.id,
      amount_paisa: order.data.amount_paisa,
      item_snapshot: order.data.item_snapshot as unknown as OrderItemSnapshot,
    },
    teacher: customer,
    baseUrl: appBaseUrl(),
  });

  if (!result.ok) {
    return errorResponse(
      "GATEWAY_INIT_FAILED",
      "Could not start the payment session. Please try again.",
      502,
      requestId,
      rateLimit,
    );
  }

  const body: CheckoutInitiatedResponse = {
    payment_attempt_id: result.paymentAttemptId,
    redirect_url: result.redirectUrl,
  };
  return jsonResponse(body, 201, requestId, rateLimit);
}

export interface InitiateCheckoutInput {
  service: Client;
  gateway: SslcommerzGateway;
  order: { id: string; amount_paisa: number; item_snapshot: OrderItemSnapshot };
  teacher: { name: string; email: string; phone: string };
  baseUrl: string;
}

export type InitiateCheckoutResult =
  | { ok: true; paymentAttemptId: string; redirectUrl: string }
  | { ok: false; reason: string };

/**
 * Creates a payment_attempt, asks the gateway for a hosted session, and records
 * the outcome. Gateway is injected so tests can supply the fake (success/fail)
 * without the network. No money moves — the attempt only reaches 'pending_gateway'.
 */
export async function initiateCheckoutSession(
  input: InitiateCheckoutInput,
): Promise<InitiateCheckoutResult> {
  const { service, gateway, order, teacher, baseUrl } = input;

  const reusableAttempt = await service
    .from("payment_attempts")
    .select("id, provider_response")
    .eq("purchase_order_id", order.id)
    .eq("provider", "sslcommerz")
    .eq("status", "pending_gateway")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (reusableAttempt.error) {
    throw reusableAttempt.error;
  }
  const reusableRedirectUrl = readGatewayPageUrl(reusableAttempt.data?.provider_response);
  if (reusableAttempt.data && reusableRedirectUrl) {
    return {
      ok: true,
      paymentAttemptId: reusableAttempt.data.id,
      redirectUrl: reusableRedirectUrl,
    };
  }

  const attempt = await service
    .from("payment_attempts")
    .insert({
      purchase_order_id: order.id,
      provider: "sslcommerz",
      status: "initiated",
      amount_paisa: order.amount_paisa,
      initiated_at: new Date().toISOString(),
    })
    .select("id")
    .single();
  if (attempt.error || !attempt.data) {
    throw attempt.error ?? new Error("failed to create payment attempt");
  }
  const paymentAttemptId = attempt.data.id;

  const resolved = resolvePriceBookEntry(order.item_snapshot.product_type);
  const productName = resolved?.entry.product_name ?? "Bujhchi purchase";
  const productCategory = resolved?.entry.product_category ?? "credits";

  const sessionRequest: SslcommerzSessionRequest = {
    total_amount: (order.amount_paisa / 100).toFixed(2),
    currency: "BDT",
    tran_id: paymentAttemptId,
    product_category: productCategory,
    product_name: productName,
    product_profile: "non-physical-goods",
    success_url: `${baseUrl}/teacher/billing/checkout/success`,
    fail_url: `${baseUrl}/teacher/billing/checkout/fail`,
    cancel_url: `${baseUrl}/teacher/billing/checkout/cancel`,
    ipn_url: `${baseUrl}/api/v1/webhooks/sslcommerz`,
    cus_name: teacher.name,
    cus_email: teacher.email,
    cus_add1: "N/A",
    cus_city: "Dhaka",
    cus_postcode: "1000",
    cus_country: "Bangladesh",
    cus_phone: teacher.phone,
    shipping_method: "NO",
    num_of_item: 1,
    emi_option: 0,
    value_a: order.id,
    value_b: paymentAttemptId,
  };

  let session: Awaited<ReturnType<SslcommerzGateway["createSession"]>> | null = null;
  try {
    session = await gateway.createSession(sessionRequest);
  } catch {
    session = null;
  }

  if (!session || session.status !== "SUCCESS" || !session.GatewayPageURL) {
    await service
      .from("payment_attempts")
      .update({
        status: "failed",
        provider_response: ({
          status: session?.status ?? "FAILED",
          failedreason: session?.failedreason ?? "gateway_unreachable",
        } as unknown) as Json,
      })
      .eq("id", paymentAttemptId);
    return { ok: false, reason: session?.failedreason ?? "gateway_init_failed" };
  }

  await service
    .from("payment_attempts")
    .update({
      status: "pending_gateway",
      provider_response: ({
        status: session.status,
        sessionkey: session.sessionkey ?? null,
        gateway_page_url: session.GatewayPageURL,
      } as unknown) as Json,
    })
    .eq("id", paymentAttemptId);

  return { ok: true, paymentAttemptId, redirectUrl: session.GatewayPageURL };
}

function readGatewayPageUrl(providerResponse: Json | null | undefined): string | null {
  if (!providerResponse || typeof providerResponse !== "object" || Array.isArray(providerResponse)) {
    return null;
  }
  const value = (providerResponse as { gateway_page_url?: unknown }).gateway_page_url;
  return typeof value === "string" && value.length > 0 ? value : null;
}
