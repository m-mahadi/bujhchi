import type { CheckoutInitiatedResponse, CreateOrderResponse, PayerType } from "@bujhchi/contracts";

import { apiPost, type ApiRequestDeps, type ApiResult } from "../api/client";

const makeKey = () => `${Date.now()}-${Math.random().toString(36).slice(2)}`;

/** Creates a pending paper-pack order priced from the server-side price book. */
export async function createPaperPackOrder(
  productType: "paper_pack_3" | "paper_pack_5" | "paper_pack_10",
  payerType: PayerType = "self",
  deps?: ApiRequestDeps,
): Promise<ApiResult<CreateOrderResponse>> {
  return apiPost<CreateOrderResponse>(
    "/api/v1/payments/orders",
    { body: { product_type: productType, payer_type: payerType }, idempotencyKey: makeKey() },
    deps,
  );
}

/** Opens an SSLCOMMERZ checkout session for a pending order; returns the gateway URL. */
export async function createCheckoutSession(
  orderId: string,
  deps?: ApiRequestDeps,
): Promise<ApiResult<CheckoutInitiatedResponse>> {
  return apiPost<CheckoutInitiatedResponse>(
    `/api/v1/payments/orders/${encodeURIComponent(orderId)}/checkout-sessions`,
    { idempotencyKey: makeKey() },
    deps,
  );
}
