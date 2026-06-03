import { errorResponse, getClientIp, jsonResponse, readJson, requestContext } from "../api/http";
import type { RateLimitResult } from "../api/rate-limit";
import { checkRateLimit } from "../api/rate-limit";
import { requireBearerAdminSession } from "../api/require-bearer-session";
import { readStepUpSecret, signStepUpToken } from "../api/step-up";
import { createAnonSupabaseClient } from "../api/supabase";

// Block 35 — POST /api/v1/admin/step-up.
//
// Mints a short-lived (5 min) step-up token after the calling admin re-enters
// their password. Required on every admin mutation via X-Step-Up-Token. The
// password and the step-up secret never appear in responses or logs.

const STEP_UP_LIMIT = 20;
const RATE_WINDOW_MS = 60_000;
const TTL_MS = 5 * 60_000;

export async function handleAdminStepUp(request: Request): Promise<Response> {
  const context = requestContext(request);
  const rateLimit = checkRateLimit("admin:step-up", getClientIp(request), STEP_UP_LIMIT, RATE_WINDOW_MS);

  try {
    return await handleAdminStepUpRequest(request, context.requestId, rateLimit);
  } catch {
    return errorResponse("INTERNAL_ERROR", "An unexpected error occurred.", 500, context.requestId, rateLimit);
  }
}

async function handleAdminStepUpRequest(
  request: Request,
  requestId: string,
  rateLimit: RateLimitResult,
): Promise<Response> {
  if (!rateLimit.allowed) {
    return errorResponse(
      "RATE_LIMIT_EXCEEDED",
      "Too many step-up requests. Please try again shortly.",
      429,
      requestId,
      rateLimit,
      undefined,
      { "Retry-After": String(rateLimit.retryAfterSeconds ?? 1) },
    );
  }

  const auth = await requireBearerAdminSession(request);
  if (!auth.ok) {
    return errorResponse(
      auth.reason === "forbidden" ? "FORBIDDEN" : "UNAUTHORIZED",
      auth.reason === "forbidden" ? "Only active admins can step up." : "Authentication is required.",
      auth.reason === "forbidden" ? 403 : 401,
      requestId,
      rateLimit,
    );
  }

  const secret = readStepUpSecret();
  if (!secret) {
    return errorResponse(
      "STEP_UP_REQUIRED",
      "Step-up authentication is not configured.",
      401,
      requestId,
      rateLimit,
    );
  }

  const rawBody = await readJson(request);
  const password =
    rawBody && typeof rawBody === "object" && typeof (rawBody as { password?: unknown }).password === "string"
      ? (rawBody as { password: string }).password
      : null;
  if (!password) {
    return errorResponse(
      "VALIDATION_FAILED",
      "A password is required.",
      400,
      requestId,
      rateLimit,
    );
  }

  // Resolve the calling admin's email from admin_users (the authenticated
  // session row), then re-authenticate against it with a fresh anon client so
  // the verification never mutates the caller's live session.
  const adminRow = await auth.supabase
    .from("admin_users")
    .select("email")
    .eq("id", auth.adminUserId)
    .maybeSingle();
  if (adminRow.error) {
    throw adminRow.error;
  }
  const email = adminRow.data?.email;
  if (!email) {
    return errorResponse(
      "STEP_UP_FAILED",
      "Step-up authentication failed.",
      401,
      requestId,
      rateLimit,
    );
  }

  const anon = createAnonSupabaseClient();
  const reauth = await anon.auth.signInWithPassword({ email, password });
  if (reauth.error || !reauth.data?.user) {
    return errorResponse(
      "STEP_UP_FAILED",
      "Step-up authentication failed.",
      401,
      requestId,
      rateLimit,
    );
  }

  const nowMs = Date.now();
  const token = signStepUpToken(auth.adminUserId, secret, nowMs, TTL_MS);
  const expiresAt = new Date(nowMs + TTL_MS).toISOString();

  return jsonResponse({ step_up_token: token, expires_at: expiresAt }, 201, requestId, rateLimit);
}
