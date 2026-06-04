import type { SignedEvidenceUrlResponse } from "@bujhchi/contracts";

import { errorResponse, getClientIp, jsonResponse, requestContext } from "../api/http";
import { checkRateLimit, type RateLimitResult } from "../api/rate-limit";
import {
  requireBearerStudentSession,
  requireBearerTeacherSession,
} from "../api/require-bearer-session";
import { teacherHasActivePlan } from "../assignments/assignment-ownership";
import { createEvidenceSignedUrl, loadAnswerImage } from "./answer-images";

const READ_LIMIT = 240;
const RATE_WINDOW_MS = 60_000;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
  // Always 404 (never 403) for an unknown/malformed id so we never reveal that
  // an image exists for someone else.
  return errorResponse(
    "EVIDENCE_NOT_FOUND",
    "Answer image was not found.",
    404,
    requestId,
    rateLimit,
  );
}

/** Resolves the caller as the owning teacher or the uploading student. */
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

  // No valid session at all → 401; a valid session that is neither a teacher
  // nor a student profile → 403.
  const unauthenticated =
    teacher.reason === "unauthorized" && student.reason === "unauthorized";
  return { ok: false, status: unauthenticated ? 401 : 403 };
}

export async function handleAnswerImageEvidence(
  request: Request,
  imageId: string,
): Promise<Response> {
  const context = requestContext(request);
  const rateLimit = checkRateLimit("evidence:answer-image", getClientIp(request), READ_LIMIT, RATE_WINDOW_MS);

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
          : "You do not have access to this answer image.",
        resolved.status,
        context.requestId,
        rateLimit,
      );
    }

    if (!UUID_PATTERN.test(imageId)) {
      return notFoundResponse(context.requestId, rateLimit);
    }

    const image = await loadAnswerImage(imageId);
    if (!image) {
      return notFoundResponse(context.requestId, rateLimit);
    }

    const authorized =
      resolved.caller.role === "teacher"
        ? image.teacher_id === resolved.caller.id
        : image.student_id === resolved.caller.id;
    if (!authorized) {
      return errorResponse(
        "FORBIDDEN",
        "You do not have access to this answer image.",
        403,
        context.requestId,
        rateLimit,
      );
    }
    if (resolved.caller.role === "teacher" && !(await teacherHasActivePlan(resolved.caller.id))) {
      return errorResponse(
        "FORBIDDEN",
        "You do not have access to this answer image.",
        403,
        context.requestId,
        rateLimit,
      );
    }

    const signed = await createEvidenceSignedUrl(image.storage_path);
    if (!signed.ok) {
      return errorResponse(
        "STORAGE_READ_URL_FAILED",
        "Could not produce a link for this answer image.",
        500,
        context.requestId,
        rateLimit,
      );
    }

    const body: SignedEvidenceUrlResponse = {
      signed_url: signed.signedUrl,
      page_order: image.page_order,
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
