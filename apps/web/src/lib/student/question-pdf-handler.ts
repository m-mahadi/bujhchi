import type { StudentQuestionPdfResponse } from "@bujhchi/contracts";

import { errorResponse, getClientIp, jsonResponse, requestContext } from "../api/http";
import {
  requireBearerStudentSession,
  requireBearerTeacherSession,
} from "../api/require-bearer-session";
import { checkRateLimit, type RateLimitResult } from "../api/rate-limit";
import { loadStudentQuestionPdf } from "./question-pdf";

const READ_LIMIT = 240;
const RATE_WINDOW_MS = 60_000;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Caller = { role: "teacher"; id: string } | { role: "student"; id: string };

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

function notFoundResponse(requestId: string, rateLimit: RateLimitResult): Response {
  return errorResponse(
    "QUESTION_PDF_NOT_FOUND",
    "Question PDF was not found.",
    404,
    requestId,
    rateLimit,
  );
}

async function resolveCaller(
  request: Request,
): Promise<{ ok: true; caller: Caller } | { ok: false; status: 401 | 403 }> {
  const teacher = await requireBearerTeacherSession(request, ["teacher"]);
  if (teacher.ok) {
    return { ok: true, caller: { role: "teacher", id: teacher.teacherId } };
  }

  const student = await requireBearerStudentSession(request);
  if (student.ok) {
    return { ok: true, caller: { role: "student", id: student.studentId } };
  }

  const unauthenticated =
    teacher.reason === "unauthorized" && student.reason === "unauthorized";
  return { ok: false, status: unauthenticated ? 401 : 403 };
}

export async function handleStudentQuestionPdf(
  request: Request,
  submissionAnswerId: string,
): Promise<Response> {
  const context = requestContext(request);
  const rateLimit = checkRateLimit(
    "student:question-pdf",
    getClientIp(request),
    READ_LIMIT,
    RATE_WINDOW_MS,
  );

  try {
    if (!rateLimit.allowed) {
      return rateLimitedResponse(context.requestId, rateLimit);
    }

    const resolved = await resolveCaller(request);
    if (!resolved.ok) {
      return errorResponse(
        resolved.status === 401 ? "UNAUTHORIZED" : "FORBIDDEN",
        resolved.status === 401
          ? "Authentication is required."
          : "You do not have access to this question PDF.",
        resolved.status,
        context.requestId,
        rateLimit,
      );
    }

    if (!UUID_PATTERN.test(submissionAnswerId)) {
      return notFoundResponse(context.requestId, rateLimit);
    }

    const result = await loadStudentQuestionPdf(resolved.caller, submissionAnswerId);
    if (!result.ok) {
      if (result.reason === "not_found") {
        return notFoundResponse(context.requestId, rateLimit);
      }
      if (result.reason === "forbidden") {
        return errorResponse(
          "FORBIDDEN",
          "You do not have access to this question PDF.",
          403,
          context.requestId,
          rateLimit,
        );
      }
      return errorResponse(
        "STORAGE_READ_URL_FAILED",
        "Could not produce a link for this question PDF.",
        500,
        context.requestId,
        rateLimit,
      );
    }

    const body: StudentQuestionPdfResponse = {
      signed_url: result.signedUrl,
      expires_in_seconds: result.expiresInSeconds,
    };
    return jsonResponse(body, 200, context.requestId, rateLimit);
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
