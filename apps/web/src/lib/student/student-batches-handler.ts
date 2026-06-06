import { errorResponse, getClientIp, jsonResponse, requestContext } from "../api/http";
import type { BearerStudentSessionResult } from "../api/require-bearer-session";
import { requireBearerStudentSession } from "../api/require-bearer-session";
import type { RateLimitResult } from "../api/rate-limit";
import { checkRateLimit } from "../api/rate-limit";
import { listStudentBatches } from "./batches";

// Matches the student deliveries read budget — a whole batch behind one
// school/coaching-centre NAT shares a public IP, so this is set generously to
// avoid 429ing a classroom on app open while still bounding single-source abuse.
const READ_LIMIT = 240;
const RATE_WINDOW_MS = 60_000;

function authErrorResponse(
  auth: Extract<BearerStudentSessionResult, { ok: false }>,
  requestId: string,
  rateLimit: RateLimitResult,
): Response {
  return errorResponse(
    auth.reason === "forbidden" ? "FORBIDDEN" : "UNAUTHORIZED",
    auth.reason === "forbidden"
      ? "Only students can view their batches."
      : "Authentication is required.",
    auth.reason === "forbidden" ? 403 : 401,
    requestId,
    rateLimit,
  );
}

export async function handleStudentBatchesList(request: Request): Promise<Response> {
  const context = requestContext(request);
  const rateLimit = checkRateLimit(
    "student:batches-list",
    getClientIp(request),
    READ_LIMIT,
    RATE_WINDOW_MS,
  );

  try {
    if (!rateLimit.allowed) {
      return errorResponse(
        "RATE_LIMIT_EXCEEDED",
        "Too many requests. Please try again shortly.",
        429,
        context.requestId,
        rateLimit,
        undefined,
        { "Retry-After": String(rateLimit.retryAfterSeconds ?? 1) },
      );
    }

    const auth = await requireBearerStudentSession(request);
    if (!auth.ok) {
      return authErrorResponse(auth, context.requestId, rateLimit);
    }

    const batches = await listStudentBatches(auth.studentId);
    return jsonResponse({ batches }, 200, context.requestId, rateLimit);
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
