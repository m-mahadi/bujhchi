import { parsePasswordResetRequest } from "@bujhchi/contracts";

import { errorResponse, getClientIp, jsonResponse, readJson, requestContext } from "../api/http";
import { checkRateLimit, type RateLimitResult } from "../api/rate-limit";
import { createAnonSupabaseClient } from "../api/supabase";

const RESET_LIMIT = 5;
const RESET_WINDOW_MS = 60_000;

export async function handlePasswordReset(request: Request): Promise<Response> {
  const context = requestContext(request);
  const rateLimit = checkRateLimit("auth:password-reset", getClientIp(request), RESET_LIMIT, RESET_WINDOW_MS);

  try {
    return await handlePasswordResetRequest(request, context.requestId, rateLimit);
  } catch {
    return errorResponse(
      "INTERNAL_ERROR",
      "An unexpected error occurred.",
      500,
      context.requestId,
      rateLimit,
    );
  }
}

async function handlePasswordResetRequest(
  request: Request,
  requestId: string,
  rateLimit: RateLimitResult,
): Promise<Response> {
  if (!rateLimit.allowed) {
    return errorResponse(
      "RATE_LIMIT_EXCEEDED",
      "Too many password reset attempts. Please try again shortly.",
      429,
      requestId,
      rateLimit,
      undefined,
      { "Retry-After": String(rateLimit.retryAfterSeconds ?? 1) },
    );
  }

  const rawBody = await readJson(request);
  const parsed = parsePasswordResetRequest(rawBody);
  if (!parsed.success) {
    return errorResponse(
      "VALIDATION_FAILED",
      "Password reset request is invalid.",
      400,
      requestId,
      rateLimit,
      parsed.details,
    );
  }

  const redirectTo = `${process.env.AUTH_REDIRECT_BASE_URL ?? "http://localhost:3000"}/auth/reset-password`;
  const result = await createAnonSupabaseClient().auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo,
  });

  if (result.error) {
    return errorResponse(
      "PASSWORD_RESET_UNAVAILABLE",
      "Password reset is temporarily unavailable.",
      503,
      requestId,
      rateLimit,
    );
  }

  return jsonResponse({ accepted: true }, 202, requestId, rateLimit);
}
