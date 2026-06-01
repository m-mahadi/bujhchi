import { errorResponse, getClientIp, jsonResponse, requestContext } from "../api/http";
import { requireBearerTeacherSession } from "../api/require-bearer-session";
import type { RateLimitResult } from "../api/rate-limit";
import { checkRateLimit } from "../api/rate-limit";
import { loadAssignmentForTeacher, teacherHasActivePlan } from "./assignment-ownership";
import { buildQuestionReviewResponse } from "./review-draft";

const REVIEW_LIMIT = 60;
const RATE_WINDOW_MS = 60_000;

export async function handleQuestionReview(
  request: Request,
  assignmentId: string,
): Promise<Response> {
  const context = requestContext(request);
  const rateLimit = checkRateLimit(
    "assignments:question-review",
    getClientIp(request),
    REVIEW_LIMIT,
    RATE_WINDOW_MS,
  );

  try {
    return await handleQuestionReviewRequest(request, assignmentId, context.requestId, rateLimit);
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

async function handleQuestionReviewRequest(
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

  if (assignment.extraction_status !== "extracted" && assignment.extraction_status !== "confirmed") {
    return errorResponse(
      "EXTRACTION_NOT_READY",
      "Question extraction must finish before you can confirm questions.",
      409,
      requestId,
      rateLimit,
    );
  }

  return jsonResponse(buildQuestionReviewResponse(assignment), 200, requestId, rateLimit);
}
