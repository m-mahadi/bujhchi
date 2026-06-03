import { createFakeSslcommerzGateway } from "./fake";
import { createSslcommerzGateway, readSslcommerzCredentialsFromEnv } from "./sslcommerz";
import type { SslcommerzGateway } from "./gateway";

export {
  SSLCOMMERZ_REQUIRED_FIELDS,
  SslcommerzGatewayError,
} from "./gateway";
export type {
  SslcommerzGateway,
  SslcommerzSessionRequest,
  SslcommerzSessionResponse,
} from "./gateway";
export { createFakeSslcommerzGateway } from "./fake";
export type { FakeSslcommerzOptions } from "./fake";
export {
  createSslcommerzGateway,
  readSslcommerzCredentialsFromEnv,
} from "./sslcommerz";
export type { SslcommerzCredentials } from "./sslcommerz";
export {
  SSLCOMMERZ_SUCCESS_STATUSES,
  isSslcommerzSuccessStatus,
  verifySslcommerzIpnSignature,
  signSslcommerzIpnPayload,
  parseSslcommerzIpnFormBody,
  readSslcommerzWebhookStorePasswd,
} from "./webhook";
export type { IpnVerifyResult } from "./webhook";

/**
 * Returns the live SSLCOMMERZ gateway when store credentials are present in env,
 * otherwise the deterministic fake. This keeps every environment without
 * credentials (CI, local dev, tests) on the hermetic fake automatically.
 */
export function getSslcommerzGateway(): SslcommerzGateway {
  const credentials = readSslcommerzCredentialsFromEnv();
  if (credentials) {
    return createSslcommerzGateway(credentials);
  }
  return createFakeSslcommerzGateway();
}
