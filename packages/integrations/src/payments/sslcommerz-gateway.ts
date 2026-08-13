import { createFakeSslcommerzGateway } from "./fake";
import type { SslcommerzGateway } from "./gateway";
import { createSslcommerzGateway, readSslcommerzCredentialsFromEnv } from "./sslcommerz";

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
