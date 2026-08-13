import {
  SSLCOMMERZ_REQUIRED_FIELDS,
  type SslcommerzGateway,
  type SslcommerzSessionRequest,
  type SslcommerzSessionResponse,
} from "./gateway";

// Deterministic, hermetic SSLCOMMERZ stand-in. Used in tests and whenever real
// store credentials are absent. It validates that the request carries every
// mandatory v4 field (so a malformed request is caught), then returns a stable
// hosted-page URL shaped like the sandbox EasyCheckout URL.
//
// CI must never hit the live provider; this is the same hermetic-fake discipline
// as fakeGrade / fakeCreditChecker.

export interface FakeSslcommerzOptions {
  /**
   * When set, the fake returns a FAILED response with this reason instead of a
   * session — used to exercise the GATEWAY_INIT_FAILED path without the network.
   */
  forceFailReason?: string;
}

const FAKE_BASE = "https://sandbox.sslcommerz.com/EasyCheckOut/testcde";

export function createFakeSslcommerzGateway(
  options: FakeSslcommerzOptions = {},
): SslcommerzGateway {
  return {
    async createSession(req: SslcommerzSessionRequest): Promise<SslcommerzSessionResponse> {
      const missing = SSLCOMMERZ_REQUIRED_FIELDS.filter((field) => {
        const value = req[field];
        return value === undefined || value === null || String(value).trim() === "";
      });
      if (missing.length > 0) {
        return {
          status: "FAILED",
          failedreason: `missing required fields: ${missing.join(", ")}`,
        };
      }

      if (options.forceFailReason) {
        return { status: "FAILED", failedreason: options.forceFailReason };
      }

      const sessionkey = `FAKE-${req.tran_id}`;
      const gatewayPageUrl = `${FAKE_BASE}${sessionkey}`;
      return {
        status: "SUCCESS",
        sessionkey,
        GatewayPageURL: gatewayPageUrl,
        redirectGatewayURL: gatewayPageUrl,
      };
    },
  };
}
