import type { SslcommerzSessionRequest } from "./gateway";
import { getSslcommerzGateway } from "./sslcommerz-gateway";

export type PaymentProviderId = "sslcommerz" | "bkash_pgw" | "nagad_pgw" | "dbbl_ipg";

export interface HostedCheckoutRequest {
  amount_paisa: number;
  currency: "BDT";
  purchase_order_id: string;
  payment_attempt_id: string;
  product_name: string;
  product_category: string;
  customer: {
    name: string;
    email: string;
    phone: string;
    address: string;
    city: string;
    postcode: string;
    country: string;
  };
  urls: {
    success: string;
    fail: string;
    cancel: string;
    ipn: string;
  };
}

export interface HostedCheckoutSession {
  provider: PaymentProviderId;
  redirect_url: string;
  provider_session_id: string | null;
}

export interface HostedCheckoutProvider {
  readonly provider: PaymentProviderId;
  createHostedCheckout(req: HostedCheckoutRequest): Promise<HostedCheckoutSession>;
}

export class UnsupportedPaymentProviderError extends Error {
  constructor(readonly requested: string) {
    super(`Unsupported payment provider: ${requested}`);
    this.name = "UnsupportedPaymentProviderError";
  }
}

class HostedCheckoutFailedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "HostedCheckoutFailedError";
  }
}

const sslcommerzHostedCheckoutProvider: HostedCheckoutProvider = {
  provider: "sslcommerz",
  async createHostedCheckout(req: HostedCheckoutRequest): Promise<HostedCheckoutSession> {
    const gateway = getSslcommerzGateway();
    const session = await gateway.createSession(toSslcommerzSessionRequest(req));
    const redirectUrl =
      session.GatewayPageURL ??
      session.redirectGatewayURL ??
      session.directPaymentURLBank ??
      session.directPaymentURLCard ??
      null;
    if (session.status !== "SUCCESS" || !redirectUrl) {
      throw new HostedCheckoutFailedError(session.failedreason ?? "gateway_init_failed");
    }
    return {
      provider: "sslcommerz",
      redirect_url: redirectUrl,
      provider_session_id: session.sessionkey ?? null,
    };
  },
};

export function getHostedCheckoutProvider(id?: string | null): HostedCheckoutProvider {
  const requested = id?.trim() || "sslcommerz";
  if (requested === "sslcommerz") {
    return sslcommerzHostedCheckoutProvider;
  }
  throw new UnsupportedPaymentProviderError(requested);
}

function toSslcommerzSessionRequest(req: HostedCheckoutRequest): SslcommerzSessionRequest {
  return {
    total_amount: (req.amount_paisa / 100).toFixed(2),
    currency: req.currency,
    tran_id: req.payment_attempt_id,
    product_category: req.product_category,
    product_name: req.product_name,
    product_profile: "non-physical-goods",
    success_url: req.urls.success,
    fail_url: req.urls.fail,
    cancel_url: req.urls.cancel,
    ipn_url: req.urls.ipn,
    cus_name: req.customer.name,
    cus_email: req.customer.email,
    cus_add1: req.customer.address,
    cus_city: req.customer.city,
    cus_postcode: req.customer.postcode,
    cus_country: req.customer.country,
    cus_phone: req.customer.phone,
    shipping_method: "NO",
    num_of_item: 1,
    emi_option: 0,
    value_a: req.purchase_order_id,
    value_b: req.payment_attempt_id,
  };
}
