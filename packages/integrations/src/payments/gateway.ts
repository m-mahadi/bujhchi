// SSLCOMMERZ v4 "Session/Initiation" API surface, mirrored field-for-field so the
// real adapter is a thin mapping and the fake is interchangeable.
//
// Reference: https://developer.sslcommerz.com/doc/v4/
//   Sandbox POST https://sandbox.sslcommerz.com/gwprocess/v4/api.php
//   Live    POST https://securepay.sslcommerz.com/gwprocess/v4/api.php
//
// store_id / store_passwd are NOT part of this request type — the real adapter
// injects them from env at the network boundary. Callers never see credentials.

export interface SslcommerzSessionRequest {
  /** Decimal taka string, 2dp, e.g. "2700.00". Gateway range 10.00–500000.00 BDT. */
  total_amount: string;
  currency: "BDT";
  /** Merchant-unique transaction id. We use the payment_attempt_id. */
  tran_id: string;
  product_category: string;
  product_name: string;
  /** SSLCOMMERZ "product_profile", e.g. "non-physical-goods". */
  product_profile: string;
  success_url: string;
  fail_url: string;
  cancel_url: string;
  /** Webhook/IPN target — Block 33's POST /api/v1/webhooks/sslcommerz. */
  ipn_url: string;
  cus_name: string;
  cus_email: string;
  cus_add1: string;
  cus_city: string;
  cus_postcode: string;
  cus_country: string;
  cus_phone: string;
  /** "NO" for non-physical goods. */
  shipping_method: "NO";
  num_of_item: number;
  emi_option: 0;
  /** Pass-through, echoed back in the webhook. We carry purchase_order_id. */
  value_a?: string;
  /** Pass-through, echoed back in the webhook. We carry payment_attempt_id. */
  value_b?: string;
}

export interface SslcommerzSessionResponse {
  status: "SUCCESS" | "FAILED";
  failedreason?: string;
  sessionkey?: string;
  /** Primary redirect target (exact v4 casing). */
  GatewayPageURL?: string;
  redirectGatewayURL?: string;
  directPaymentURLBank?: string;
  directPaymentURLCard?: string;
  gw?: unknown;
}

export interface SslcommerzGateway {
  createSession(req: SslcommerzSessionRequest): Promise<SslcommerzSessionResponse>;
}

/** Mandatory request fields the gateway requires to be present and non-empty. */
export const SSLCOMMERZ_REQUIRED_FIELDS: readonly (keyof SslcommerzSessionRequest)[] = [
  "total_amount",
  "currency",
  "tran_id",
  "product_category",
  "product_name",
  "product_profile",
  "success_url",
  "fail_url",
  "cancel_url",
  "ipn_url",
  "cus_name",
  "cus_email",
  "cus_add1",
  "cus_city",
  "cus_postcode",
  "cus_country",
  "cus_phone",
  "shipping_method",
] as const;

export class SslcommerzGatewayError extends Error {
  constructor(
    message: string,
    readonly reason: string,
  ) {
    super(message);
    this.name = "SslcommerzGatewayError";
  }
}
