import { createHash, timingSafeEqual } from "node:crypto";

// SSLCOMMERZ IPN (Instant Payment Notification) signature verification, mirrored
// field-for-field from the documented v4 algorithm so the production check and
// the test path are identical. Pure crypto — no network, no subscription needed.
//
// Reference: https://developer.sslcommerz.com/doc/v4/ -> "IPN" / "Order Validation".
// The provider posts `verify_key` (a comma-separated list of the param names that
// participate in the hash) and `verify_sign` (the MD5 hash). To verify:
//   1. For each name in verify_key, take `name=value` from the posted params.
//   2. Add `store_passwd = md5(store_passwd)`.
//   3. Sort the pairs by key, join with '&'.
//   4. md5() the result and compare to verify_sign.
//
// store_passwd is the merchant's store password (same credential as the gateway).
// It is never logged and never leaves the server.

/** IPN `status` values that mean the payment succeeded. */
export const SSLCOMMERZ_SUCCESS_STATUSES: readonly string[] = ["VALID", "VALIDATED"] as const;

export function isSslcommerzSuccessStatus(status: string | undefined | null): boolean {
  return status != null && SSLCOMMERZ_SUCCESS_STATUSES.includes(status.toUpperCase());
}

function md5(value: string): string {
  return createHash("md5").update(value, "utf8").digest("hex");
}

function buildHashString(
  params: Record<string, string>,
  fieldNames: string[],
  storePasswd: string,
): string {
  const pairs = new Map<string, string>();
  for (const name of fieldNames) {
    const value = params[name];
    if (value !== undefined) {
      pairs.set(name, value);
    }
  }
  // The store password participates as its md5 digest, never in clear text.
  pairs.set("store_passwd", md5(storePasswd));

  return [...pairs.keys()]
    .sort()
    .map((key) => `${key}=${pairs.get(key)}`)
    .join("&");
}

export interface IpnVerifyResult {
  valid: boolean;
  reason?: string;
}

/**
 * Verifies an IPN payload's `verify_sign` against the store password. Returns
 * `{ valid: false, reason }` instead of throwing so the caller maps it to a 400.
 */
export function verifySslcommerzIpnSignature(
  params: Record<string, string>,
  storePasswd: string,
): IpnVerifyResult {
  const verifySign = params.verify_sign;
  const verifyKey = params.verify_key;
  if (!verifySign || !verifyKey) {
    return { valid: false, reason: "missing_signature_fields" };
  }
  if (!storePasswd) {
    return { valid: false, reason: "store_password_unavailable" };
  }

  const fieldNames = verifyKey
    .split(",")
    .map((name) => name.trim())
    .filter((name) => name.length > 0);

  const expected = md5(buildHashString(params, fieldNames, storePasswd));
  // Constant-time comparison — never short-circuit on the first differing byte,
  // so the response time does not leak how much of the signature was correct.
  const expectedBuf = Buffer.from(expected, "utf8");
  const providedBuf = Buffer.from(verifySign.toLowerCase(), "utf8");
  if (expectedBuf.length !== providedBuf.length || !timingSafeEqual(expectedBuf, providedBuf)) {
    return { valid: false, reason: "signature_mismatch" };
  }
  return { valid: true };
}

/**
 * Produces `{ verify_key, verify_sign }` for a param set using the SAME algorithm
 * as the verifier. Used by tests (and any future signed-fixture tooling) to build
 * genuinely-valid payloads; it documents the algorithm in one place. Excludes the
 * signature meta-fields from the key list.
 */
export function signSslcommerzIpnPayload(
  params: Record<string, string>,
  storePasswd: string,
): { verify_key: string; verify_sign: string } {
  const fieldNames = Object.keys(params)
    .filter((name) => name !== "verify_sign" && name !== "verify_key")
    .sort();
  const verifyKey = fieldNames.join(",");
  const verifySign = md5(buildHashString(params, fieldNames, storePasswd));
  return { verify_key: verifyKey, verify_sign: verifySign };
}

/** Parses an `application/x-www-form-urlencoded` IPN body into a flat string map. */
export function parseSslcommerzIpnFormBody(raw: string): Record<string, string> {
  const params = new URLSearchParams(raw);
  const out: Record<string, string> = {};
  for (const [key, value] of params.entries()) {
    out[key] = value;
  }
  return out;
}

/**
 * Reads the store password used to verify IPN signatures from env. Same credential
 * as the gateway (`SSLCZ_STORE_PASSWD`). Absent in beta (the webhook is never
 * called without a live subscription) -> the handler returns a 503.
 */
export function readSslcommerzWebhookStorePasswd(): string | null {
  return process.env.SSLCZ_STORE_PASSWD ?? null;
}
