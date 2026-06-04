import type { Database, Json } from "@bujhchi/db";
import {
  isSslcommerzSuccessStatus,
  parseSslcommerzIpnFormBody,
  readSslcommerzWebhookStorePasswd,
  verifySslcommerzIpnSignature,
} from "@bujhchi/integrations";
import type { SupabaseClient } from "@supabase/supabase-js";

import { errorResponse, getClientIp, jsonResponse, requestContext } from "../api/http";
import type { RateLimitResult } from "../api/rate-limit";
import { checkRateLimit } from "../api/rate-limit";
import { createServiceSupabaseClient } from "../api/supabase";

type Client = SupabaseClient<Database>;

const WEBHOOK_LIMIT = 600;
const RATE_WINDOW_MS = 60_000;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface SslcommerzWebhookDeps {
  /** Injectable for tests; defaults to the service-role client. */
  service?: Client;
  /** Injectable for tests; defaults to SSLCZ_STORE_PASSWD from env. */
  storePasswd?: string | null;
}

interface FulfillResult {
  result_code: string;
  fulfillment_id: string | null;
  fulfilled_now: boolean;
}

/**
 * POST /api/v1/webhooks/sslcommerz — unauthenticated. Security comes from
 * verifying the IPN signature over the raw posted params, not a JWT. On a
 * verified successful payment, fulfillment runs in one Postgres transaction
 * (the fulfill_sslcommerz_webhook RPC). We return 200 only once the whole
 * fulfillment committed (or was already committed); any error -> 500 so
 * SSLCOMMERZ retries, and the order-level guard makes the retry a no-op.
 */
export async function handleSslcommerzWebhook(
  request: Request,
  deps: SslcommerzWebhookDeps = {},
): Promise<Response> {
  const context = requestContext(request);
  const rateLimit = checkRateLimit(
    "webhooks:sslcommerz",
    getClientIp(request),
    WEBHOOK_LIMIT,
    RATE_WINDOW_MS,
  );

  try {
    return await handleWebhookRequest(request, context.requestId, rateLimit, deps);
  } catch {
    // Any DB/transaction failure -> 500 with no partial state (the RPC is one
    // transaction; a thrown client did nothing). SSLCOMMERZ will retry.
    return errorResponse("INTERNAL_ERROR", "Webhook processing failed.", 500, context.requestId, rateLimit);
  }
}

async function handleWebhookRequest(
  request: Request,
  requestId: string,
  rateLimit: RateLimitResult,
  deps: SslcommerzWebhookDeps,
): Promise<Response> {
  if (!rateLimit.allowed) {
    return errorResponse(
      "RATE_LIMIT_EXCEEDED",
      "Too many webhook requests.",
      429,
      requestId,
      rateLimit,
      undefined,
      { "Retry-After": String(rateLimit.retryAfterSeconds ?? 1) },
    );
  }

  const storePasswd = deps.storePasswd ?? readSslcommerzWebhookStorePasswd();
  if (!storePasswd) {
    // Beta: no live subscription wired, so the webhook is never actually called.
    // Without the store password we cannot verify a signature — fail closed.
    return errorResponse(
      "WEBHOOK_NOT_CONFIGURED",
      "Payment webhook is not configured.",
      503,
      requestId,
      rateLimit,
    );
  }

  const raw = await request.text();
  const params = parseSslcommerzIpnFormBody(raw);

  const signature = verifySslcommerzIpnSignature(params, storePasswd);
  if (!signature.valid) {
    return errorResponse(
      "WEBHOOK_SIGNATURE_INVALID",
      "Webhook signature verification failed.",
      400,
      requestId,
      rateLimit,
    );
  }

  const service = deps.service ?? createServiceSupabaseClient();
  const orderId = params.value_a;
  const paymentAttemptId = params.value_b ?? params.tran_id;
  const providerTransactionId = params.val_id ?? params.bank_tran_id ?? params.tran_id ?? null;
  const idempotencyKey = params.val_id ?? params.tran_id ?? providerTransactionId ?? raw;

  // Non-success statuses (FAILED/CANCELLED/...) are acknowledged but never
  // fulfilled. Best-effort mark the attempt; never touch the order.
  if (!isSslcommerzSuccessStatus(params.status)) {
    if (paymentAttemptId && UUID_PATTERN.test(paymentAttemptId)) {
      const attemptStatus = params.status?.toUpperCase() === "CANCELLED" ? "cancelled" : "failed";
      await service
        .from("payment_attempts")
        .update({ status: attemptStatus, completed_at: new Date().toISOString() })
        .eq("id", paymentAttemptId);
    }
    return jsonResponse({ status: "ignored" }, 200, requestId, rateLimit);
  }

  if (!orderId || !UUID_PATTERN.test(orderId)) {
    return errorResponse(
      "WEBHOOK_ORDER_NOT_FOUND",
      "Order not found.",
      404,
      requestId,
      rateLimit,
    );
  }
  if (!paymentAttemptId || !UUID_PATTERN.test(paymentAttemptId)) {
    return errorResponse(
      "WEBHOOK_ATTEMPT_MISMATCH",
      "Webhook payment attempt does not belong to the order.",
      422,
      requestId,
      rateLimit,
    );
  }

  const amountPaisa = parseAmountPaisa(params.amount);
  if (amountPaisa === null) {
    return errorResponse(
      "WEBHOOK_AMOUNT_MISMATCH",
      "Webhook amount does not match the order.",
      422,
      requestId,
      rateLimit,
    );
  }

  // The generated Args type marks every param non-null, but the SQL function
  // accepts null for provider_transaction_id. Cast to preserve that null
  // semantic while keeping amount/payment-attempt validation in the handler.
  const rpc = await service.rpc("fulfill_sslcommerz_webhook", {
    p_order_id: orderId,
    p_payment_attempt_id: paymentAttemptId,
    p_provider_transaction_id: providerTransactionId,
    p_idempotency_key: idempotencyKey,
    p_amount_paisa: amountPaisa,
    p_payload: params as unknown as Json,
  } as unknown as Database["public"]["Functions"]["fulfill_sslcommerz_webhook"]["Args"]);
  if (rpc.error) {
    // Surfaces to the outer catch -> 500, full rollback, SSLCOMMERZ retries.
    throw rpc.error;
  }

  const result = (rpc.data?.[0] ?? null) as FulfillResult | null;
  switch (result?.result_code) {
    case "fulfilled":
      return jsonResponse({ status: "fulfilled" }, 200, requestId, rateLimit);
    case "already_fulfilled":
      return jsonResponse({ status: "already_fulfilled" }, 200, requestId, rateLimit);
    case "duplicate_delivery":
      return jsonResponse({ status: "duplicate" }, 200, requestId, rateLimit);
    case "amount_mismatch":
      return errorResponse(
        "WEBHOOK_AMOUNT_MISMATCH",
        "Webhook amount does not match the order.",
        422,
        requestId,
        rateLimit,
      );
    case "attempt_mismatch":
      return errorResponse(
        "WEBHOOK_ATTEMPT_MISMATCH",
        "Webhook payment attempt does not belong to the order.",
        422,
        requestId,
        rateLimit,
      );
    case "order_not_found":
      return errorResponse(
        "WEBHOOK_ORDER_NOT_FOUND",
        "Order not found.",
        404,
        requestId,
        rateLimit,
      );
    case "order_not_fulfillable":
      return errorResponse(
        "WEBHOOK_ORDER_NOT_FULFILLABLE",
        "This order can no longer be fulfilled.",
        409,
        requestId,
        rateLimit,
      );
    default:
      // Unknown result code -> treat as a server error so the provider retries.
      throw new Error(`unexpected fulfillment result_code: ${result?.result_code ?? "null"}`);
  }
}

/** Converts the IPN `amount` (taka decimal, e.g. "2700.00") to integer paisa. */
function parseAmountPaisa(amount: string | undefined): number | null {
  if (amount === undefined || amount.trim() === "") {
    return null;
  }
  const value = Number(amount);
  if (!Number.isFinite(value)) {
    return null;
  }
  return Math.round(value * 100);
}
