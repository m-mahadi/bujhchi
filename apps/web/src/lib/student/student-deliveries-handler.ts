import { errorResponse, getClientIp, jsonResponse, requestContext } from "../api/http";
import type { BearerStudentSessionResult } from "../api/require-bearer-session";
import { requireBearerStudentSession } from "../api/require-bearer-session";
import type { RateLimitResult } from "../api/rate-limit";
import { checkRateLimit } from "../api/rate-limit";
import { getStudentDelivery, listStudentDeliveries } from "./deliveries";

// Per-IP budget for these cheap authenticated GET reads. Set generously
// because a whole batch behind one school/coaching-centre NAT shares a public
// IP; a tighter per-IP limit would 429 a whole classroom on app open. Still
// bounds abuse from a single source. (Per-student keying is the future
// hardening if this proves insufficient.)
const READ_LIMIT = 240;
const RATE_WINDOW_MS = 60_000;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function rateLimitedResponse(requestId: string, rateLimit: RateLimitResult): Response {
  return errorResponse(
    "RATE_LIMIT_EXCEEDED",
    "Too many requests. Please try again shortly.",
    429,
    requestId,
    rateLimit,
    undefined,
    { "Retry-After": String(rateLimit.retryAfterSeconds ?? 1) },
  );
}

function authErrorResponse(
  auth: Extract<BearerStudentSessionResult, { ok: false }>,
  requestId: string,
  rateLimit: RateLimitResult,
): Response {
  return errorResponse(
    auth.reason === "forbidden" ? "FORBIDDEN" : "UNAUTHORIZED",
    auth.reason === "forbidden"
      ? "Only students can view their assignments."
      : "Authentication is required.",
    auth.reason === "forbidden" ? 403 : 401,
    requestId,
    rateLimit,
  );
}

export async function handleStudentDeliveriesList(request: Request): Promise<Response> {
  const context = requestContext(request);
  const rateLimit = checkRateLimit(
    "student:deliveries-list",
    getClientIp(request),
    READ_LIMIT,
    RATE_WINDOW_MS,
  );

  try {
    if (!rateLimit.allowed) {
      return rateLimitedResponse(context.requestId, rateLimit);
    }

    const auth = await requireBearerStudentSession(request);
    if (!auth.ok) {
      return authErrorResponse(auth, context.requestId, rateLimit);
    }

    const deliveries = await listStudentDeliveries(auth.studentId);
    return jsonResponse({ deliveries }, 200, context.requestId, rateLimit);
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

export async function handleStudentDeliveryDetail(
  request: Request,
  deliveryId: string,
): Promise<Response> {
  const context = requestContext(request);
  const rateLimit = checkRateLimit(
    "student:delivery-detail",
    getClientIp(request),
    READ_LIMIT,
    RATE_WINDOW_MS,
  );

  try {
    if (!rateLimit.allowed) {
      return rateLimitedResponse(context.requestId, rateLimit);
    }

    const auth = await requireBearerStudentSession(request);
    if (!auth.ok) {
      return authErrorResponse(auth, context.requestId, rateLimit);
    }

    // A malformed id can never match a real delivery; treat it as not-found so
    // we never leak whether a given delivery exists for another student.
    if (!UUID_PATTERN.test(deliveryId)) {
      return errorResponse(
        "DELIVERY_NOT_FOUND",
        "Assignment was not found.",
        404,
        context.requestId,
        rateLimit,
      );
    }

    const detail = await getStudentDelivery(auth.studentId, deliveryId);
    if (!detail) {
      return errorResponse(
        "DELIVERY_NOT_FOUND",
        "Assignment was not found.",
        404,
        context.requestId,
        rateLimit,
      );
    }

    return jsonResponse(detail, 200, context.requestId, rateLimit);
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
