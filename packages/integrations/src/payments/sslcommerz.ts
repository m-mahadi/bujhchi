import {
  SslcommerzGatewayError,
  type SslcommerzGateway,
  type SslcommerzSessionRequest,
  type SslcommerzSessionResponse,
} from "./gateway";

// Real SSLCOMMERZ v4 session adapter. Env-gated and UNEXERCISED until a real
// subscription + credentials exist; tests and credential-less environments use
// the fake instead (see ./index.ts). When wired, this is the only code that
// touches the live provider.
//
// NEVER log store_passwd or the raw response. Server-side only.

const SANDBOX_URL = "https://sandbox.sslcommerz.com/gwprocess/v4/api.php";
const LIVE_URL = "https://securepay.sslcommerz.com/gwprocess/v4/api.php";

export interface SslcommerzCredentials {
  storeId: string;
  storePasswd: string;
  isSandbox: boolean;
}

export function readSslcommerzCredentialsFromEnv(): SslcommerzCredentials | null {
  const storeId = process.env.SSLCZ_STORE_ID;
  const storePasswd = process.env.SSLCZ_STORE_PASSWD;
  if (!storeId || !storePasswd) {
    return null;
  }
  // Default to sandbox unless explicitly set to a live/false value.
  const isSandbox = process.env.SSLCZ_IS_SANDBOX !== "false";
  return { storeId, storePasswd, isSandbox };
}

export function createSslcommerzGateway(credentials: SslcommerzCredentials): SslcommerzGateway {
  const endpoint = credentials.isSandbox ? SANDBOX_URL : LIVE_URL;

  return {
    async createSession(req: SslcommerzSessionRequest): Promise<SslcommerzSessionResponse> {
      const form = new URLSearchParams();
      form.set("store_id", credentials.storeId);
      form.set("store_passwd", credentials.storePasswd);
      for (const [key, value] of Object.entries(req)) {
        if (value !== undefined && value !== null) {
          form.set(key, String(value));
        }
      }

      let response: Response;
      try {
        response = await fetch(endpoint, {
          method: "POST",
          headers: { "content-type": "application/x-www-form-urlencoded" },
          body: form.toString(),
        });
      } catch (cause) {
        throw new SslcommerzGatewayError("SSLCOMMERZ session request failed", "network_error");
      }

      if (!response.ok) {
        throw new SslcommerzGatewayError(
          `SSLCOMMERZ returned HTTP ${response.status}`,
          "http_error",
        );
      }

      let parsed: SslcommerzSessionResponse;
      try {
        parsed = (await response.json()) as SslcommerzSessionResponse;
      } catch {
        throw new SslcommerzGatewayError("SSLCOMMERZ returned an unparseable body", "bad_response");
      }

      return parsed;
    },
  };
}
