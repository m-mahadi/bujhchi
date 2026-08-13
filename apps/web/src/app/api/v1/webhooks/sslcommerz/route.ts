import { handleSslcommerzWebhook } from "../../../../../lib/payments/webhook";

// Unauthenticated by design — security is the IPN signature, not a JWT.
export async function POST(request: Request): Promise<Response> {
  return handleSslcommerzWebhook(request);
}
