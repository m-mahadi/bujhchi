import { errorResponse, getClientIp, jsonResponse, requestContext } from "../api/http";
import { requireBearerTeacherSession } from "../api/require-bearer-session";
import type { RateLimitResult } from "../api/rate-limit";
import { checkRateLimit } from "../api/rate-limit";
import { loadAssignmentForTeacher, teacherHasActivePlan } from "./assignment-ownership";
import { createAssignmentMaterialReadUrls } from "./material-read-urls";

const READ_URL_LIMIT = 60;
const RATE_WINDOW_MS = 60_000;

export async function handleMaterialReadUrls(
  request: Request,
  assignmentId: string,
): Promise<Response> {
  const context = requestContext(request);
  const rateLimit = checkRateLimit(
    "assignments:material-read-urls",
    getClientIp(request),
    READ_URL_LIMIT,
    RATE_WINDOW_MS,
  );

  try {
    return await handleMaterialReadUrlsRequest(
      request,
      assignmentId,
      context.requestId,
      rateLimit,
    );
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

async function handleMaterialReadUrlsRequest(
  request: Request,
  assignmentId: string,
  requestId: string,
  rateLimit: RateLimitResult,
): Promise<Response> {
  if (!rateLimit.allowed) {
    return errorResponse(
      "RATE_LIMIT_EXCEEDED",
      "Too many assignment requests. Please try again shortly.",
      429,
      requestId,
      rateLimit,
      undefined,
      { "Retry-After": String(rateLimit.retryAfterSeconds ?? 1) },
    );
  }

  const auth = await requireBearerTeacherSession(request);
  if (!auth.ok) {
    return errorResponse(
      auth.reason === "forbidden" ? "FORBIDDEN" : "UNAUTHORIZED",
      auth.reason === "forbidden"
        ? "Only teachers with an active plan can manage assignments."
        : "Authentication is required.",
      auth.reason === "forbidden" ? 403 : 401,
      requestId,
      rateLimit,
    );
  }

  if (!(await teacherHasActivePlan(auth.teacherId))) {
    return errorResponse(
      "FORBIDDEN",
      "Only teachers with an active plan can manage assignments.",
      403,
      requestId,
      rateLimit,
    );
  }

  const assignment = await loadAssignmentForTeacher(auth.teacherId, assignmentId);
  if (!assignment) {
    return errorResponse(
      "ASSIGNMENT_NOT_FOUND",
      "Assignment was not found.",
      404,
      requestId,
      rateLimit,
    );
  }

  const urls = await createAssignmentMaterialReadUrls(assignment);
  if (!urls.ok) {
    const code = urls.code === "MATERIAL_NOT_READY" ? "MATERIAL_NOT_READY" : "STORAGE_READ_URL_FAILED";
    const message =
      urls.code === "MATERIAL_NOT_READY"
        ? "Upload both PDFs before opening reference documents."
        : "Could not prepare document URLs. Please retry.";
    const status = urls.code === "MATERIAL_NOT_READY" ? 409 : 503;
    return errorResponse(code, message, status, requestId, rateLimit);
  }

  return jsonResponse(urls.body, 200, requestId, rateLimit);
}
