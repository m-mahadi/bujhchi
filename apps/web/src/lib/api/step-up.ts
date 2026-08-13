import { createHmac, timingSafeEqual } from "node:crypto";

// Block 35 — stateless HMAC step-up token.
//
// Proves the calling admin re-entered their password within the last 5 minutes.
// No new table: the token is self-contained and verified by recomputing the
// HMAC. The signing secret comes from ADMIN_STEP_UP_SECRET and must never be
// logged, returned, or written to audit metadata.
//
//   token = base64url(JSON{admin_user_id, exp}) + '.' + base64url(HMAC_SHA256(payloadB64, secret))

const DEFAULT_TTL_MS = 5 * 60_000;

export interface StepUpVerifyResult {
  valid: boolean;
  adminUserId?: string;
  reason?: "malformed" | "bad_signature" | "expired";
}

function base64url(input: Buffer | string): string {
  return Buffer.from(input).toString("base64url");
}

function signPayload(payloadB64: string, secret: string): Buffer {
  return createHmac("sha256", secret).update(payloadB64).digest();
}

export function signStepUpToken(
  adminUserId: string,
  secret: string,
  nowMs: number = Date.now(),
  ttlMs: number = DEFAULT_TTL_MS,
): string {
  const payloadB64 = base64url(
    JSON.stringify({ admin_user_id: adminUserId, exp: nowMs + ttlMs }),
  );
  const signatureB64 = base64url(signPayload(payloadB64, secret));
  return `${payloadB64}.${signatureB64}`;
}

export function verifyStepUpToken(
  token: string,
  secret: string,
  nowMs: number = Date.now(),
): StepUpVerifyResult {
  if (typeof token !== "string" || token.length === 0) {
    return { valid: false, reason: "malformed" };
  }

  const parts = token.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return { valid: false, reason: "malformed" };
  }

  const [payloadB64, signatureB64] = parts;

  let providedSignature: Buffer;
  try {
    providedSignature = Buffer.from(signatureB64, "base64url");
  } catch {
    return { valid: false, reason: "malformed" };
  }

  const expectedSignature = signPayload(payloadB64, secret);

  // Guard equal length before timingSafeEqual (it throws on length mismatch).
  if (
    providedSignature.length !== expectedSignature.length ||
    !timingSafeEqual(providedSignature, expectedSignature)
  ) {
    return { valid: false, reason: "bad_signature" };
  }

  let payload: unknown;
  try {
    payload = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8"));
  } catch {
    return { valid: false, reason: "malformed" };
  }

  if (
    typeof payload !== "object" ||
    payload === null ||
    typeof (payload as { admin_user_id?: unknown }).admin_user_id !== "string" ||
    typeof (payload as { exp?: unknown }).exp !== "number"
  ) {
    return { valid: false, reason: "malformed" };
  }

  const { admin_user_id, exp } = payload as { admin_user_id: string; exp: number };

  if (exp <= nowMs) {
    return { valid: false, reason: "expired" };
  }

  return { valid: true, adminUserId: admin_user_id };
}

export function readStepUpSecret(): string | null {
  const explicit = process.env.ADMIN_STEP_UP_SECRET;
  if (explicit) {
    return explicit;
  }

  // Fallback: derive a stable signing secret from the server-only service-role
  // key so step-up works in production without a separate env var. The service
  // key never leaves the server and is always present where admin mutations run;
  // setting ADMIN_STEP_UP_SECRET overrides this. The fixed label domain-separates
  // this from any other use of the key.
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (serviceKey) {
    return createHmac("sha256", serviceKey).update("bujhchi.admin.step-up.v1").digest("base64url");
  }

  return null;
}
