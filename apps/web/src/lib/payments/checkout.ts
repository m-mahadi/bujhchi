import type { CheckoutInitiatedResponse, OrderItemSnapshot } from "@bujhchi/contracts";
import { resolvePriceBookEntry } from "@bujhchi/contracts";
import type { Database, Json } from "@bujhchi/db";
import type { HostedCheckoutProvider, HostedCheckoutRequest } from "@bujhchi/integrations";
import { getHostedCheckoutProvider, UnsupportedPaymentProviderError } from "@bujhchi/integrations";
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

  const requestedProvider = await readRequestedProvider(request);
  let checkoutProvider: HostedCheckoutProvider;
  try {
    checkoutProvider = getHostedCheckoutProvider(requestedProvider);
  } catch (error) {
    if (error instanceof UnsupportedPaymentProviderError) {
      return errorResponse(
        "VALIDATION_FAILED",
        "Checkout request is invalid.",
        400,
        requestId,
        rateLimit,
      );
    }
    throw error;
  }

  const result = await initiateCheckoutSession({
    service,
    provider: checkoutProvider,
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
  provider: HostedCheckoutProvider;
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
  const { service, provider, order, teacher, baseUrl } = input;
  const providerId = provider.provider;

  const reusableAttempt = await service
    .from("payment_attempts")
    .select("id, provider_response")
    .eq("purchase_order_id", order.id)
    .eq("provider", providerId)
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
      provider: providerId,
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

  const sessionRequest: HostedCheckoutRequest = {
    amount_paisa: order.amount_paisa,
    currency: "BDT",
    purchase_order_id: order.id,
    payment_attempt_id: paymentAttemptId,
    product_category: productCategory,
    product_name: productName,
    customer: {
      name: teacher.name,
      email: teacher.email,
      phone: teacher.phone,
      address: "N/A",
      city: "Dhaka",
      postcode: "1000",
      country: "Bangladesh",
    },
    urls: {
      success: `${baseUrl}/teacher/billing/checkout/success`,
      fail: `${baseUrl}/teacher/billing/checkout/fail`,
      cancel: `${baseUrl}/teacher/billing/checkout/cancel`,
      ipn: `${baseUrl}/api/v1/webhooks/sslcommerz`,
    },
  };

  let session: Awaited<ReturnType<HostedCheckoutProvider["createHostedCheckout"]>> | null = null;
  let providerResponseFailureReason = "gateway_unreachable";
  let resultFailureReason = "gateway_init_failed";
  try {
    session = await provider.createHostedCheckout(sessionRequest);
  } catch (error) {
    session = null;
    if (
      error instanceof Error &&
      error.name === "HostedCheckoutFailedError" &&
      error.message.length > 0
    ) {
      providerResponseFailureReason = error.message;
      resultFailureReason = error.message;
    }
  }

  if (!session || !session.redirect_url) {
    await service
      .from("payment_attempts")
      .update({
        status: "failed",
        provider_response: ({
          status: "FAILED",
          failedreason: providerResponseFailureReason,
        } as unknown) as Json,
      })
      .eq("id", paymentAttemptId);
    return { ok: false, reason: resultFailureReason };
  }

  await service
    .from("payment_attempts")
    .update({
      status: "pending_gateway",
      provider_response: ({
        status: "SUCCESS",
        sessionkey: session.provider_session_id,
        gateway_page_url: session.redirect_url,
      } as unknown) as Json,
    })
    .eq("id", paymentAttemptId);

  return { ok: true, paymentAttemptId, redirectUrl: session.redirect_url };
}

function readGatewayPageUrl(providerResponse: Json | null | undefined): string | null {
  if (!providerResponse || typeof providerResponse !== "object" || Array.isArray(providerResponse)) {
    return null;
  }
  const value = (providerResponse as { gateway_page_url?: unknown }).gateway_page_url;
  return typeof value === "string" && value.length > 0 ? value : null;
}

async function readRequestedProvider(request: Request): Promise<string | null> {
  const raw = await request.text();
  if (raw.trim() === "") {
    return null;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return null;
  }
  const provider = (parsed as { provider?: unknown }).provider;
  return typeof provider === "string" && provider.trim() !== "" ? provider.trim() : null;
}
