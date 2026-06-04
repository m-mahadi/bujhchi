import type { Json } from "@bujhchi/db";

import { errorResponse } from "../api/http";
import type { beginIdempotentRequest } from "../api/idempotency";
import type { RateLimitResult } from "../api/rate-limit";
import { readStepUpSecret, verifyStepUpToken } from "../api/step-up";

// Block 39 — shared helpers for the new admin mutation endpoints. These mirror
// the inline helpers Block 35's credit-grants/refunds handlers use so every
// admin mutation enforces the same Bearer + step-up + idempotency contract.

/** True only when X-Step-Up-Token is a valid, unexpired token minted for this admin. */
export function verifyStepUp(request: Request, adminUserId: string): boolean {
  const token = request.headers.get("X-Step-Up-Token");
  if (!token) return false;
  const secret = readStepUpSecret();
  if (!secret) return false;
  const result = verifyStepUpToken(token, secret);
  return result.valid && result.adminUserId === adminUserId;
}

export function idempotencyErrorResponse(
  idempotency: Awaited<ReturnType<typeof beginIdempotentRequest>>,
  requestId: string,
  rateLimit: RateLimitResult,
): Response | null {
  if (idempotency.status === "missing" || idempotency.status === "invalid") {
    return errorResponse(
      "IDEMPOTENCY_KEY_REQUIRED",
      "This request requires a valid Idempotency-Key header.",
      400,
      requestId,
      rateLimit,
    );
  }
  if (idempotency.status === "reused") {
    return errorResponse(
      "IDEMPOTENCY_KEY_REUSED",
      "This idempotency key was used with a different request.",
      422,
      requestId,
      rateLimit,
    );
  }
  if (idempotency.status === "in_flight") {
    return errorResponse(
      "IDEMPOTENCY_IN_PROGRESS",
      "A request with this idempotency key is already in progress.",
      409,
      requestId,
      rateLimit,
      undefined,
      { "Retry-After": "1" },
    );
  }
  return null;
}

export function errorBody(code: string, message: string, requestId: string): Json {
  return { error: { code, message, request_id: requestId } } as unknown as Json;
}
