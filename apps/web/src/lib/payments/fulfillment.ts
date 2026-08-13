import type { Database, Json } from "@bujhchi/db";
import type { SupabaseClient } from "@supabase/supabase-js";

type Client = SupabaseClient<Database>;

interface FulfillResult {
  result_code: string;
  fulfillment_id: string | null;
  fulfilled_now: boolean;
}

interface UntypedRpcClient {
  rpc(
    fn: string,
    args: Record<string, unknown>,
  ): Promise<{ data: FulfillResult[] | null; error: unknown }>;
}

interface FulfillVerifiedPaymentInput {
  provider: string;
  orderId: string;
  paymentAttemptId: string;
  providerTransactionId: string | null;
  idempotencyKey: string;
  amountPaisa: number;
  payload: Json;
}

export type FulfillVerifiedPaymentResult =
  | { ok: true; status: "fulfilled" | "already_fulfilled" | "duplicate" }
  | { ok: false; code: string; message: string; httpStatus: number };

export async function fulfillVerifiedPayment(
  service: Client,
  input: FulfillVerifiedPaymentInput,
): Promise<FulfillVerifiedPaymentResult> {
  const rpc = await (service as unknown as UntypedRpcClient).rpc("fulfill_verified_payment", {
    p_provider: input.provider,
    p_order_id: input.orderId,
    p_payment_attempt_id: input.paymentAttemptId,
    p_provider_transaction_id: input.providerTransactionId,
    p_idempotency_key: input.idempotencyKey,
    p_amount_paisa: input.amountPaisa,
    p_payload: input.payload,
  });
  if (rpc.error) {
    throw rpc.error;
  }

  const result = (rpc.data?.[0] ?? null) as FulfillResult | null;
  switch (result?.result_code) {
    case "fulfilled":
      return { ok: true, status: "fulfilled" };
    case "already_fulfilled":
      return { ok: true, status: "already_fulfilled" };
    case "duplicate_delivery":
      return { ok: true, status: "duplicate" };
    case "amount_mismatch":
      return {
        ok: false,
        code: "WEBHOOK_AMOUNT_MISMATCH",
        message: "Webhook amount does not match the order.",
        httpStatus: 422,
      };
    case "attempt_mismatch":
      return {
        ok: false,
        code: "WEBHOOK_ATTEMPT_MISMATCH",
        message: "Webhook payment attempt does not belong to the order.",
        httpStatus: 422,
      };
    case "order_not_found":
      return {
        ok: false,
        code: "WEBHOOK_ORDER_NOT_FOUND",
        message: "Order not found.",
        httpStatus: 404,
      };
    case "order_not_fulfillable":
      return {
        ok: false,
        code: "WEBHOOK_ORDER_NOT_FULFILLABLE",
        message: "This order can no longer be fulfilled.",
        httpStatus: 409,
      };
    default:
      throw new Error(`unexpected fulfillment result_code: ${result?.result_code ?? "null"}`);
  }
}
