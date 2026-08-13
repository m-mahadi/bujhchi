import type {
  CreateTeacherAssignmentFromBankResponse,
  GenerateTeacherBankSetResponse,
  TeacherBankQuestionDetailsResponse,
  TeacherQuestionBankPdfResponse,
  TeacherQuestionBankSubjectsResponse,
  TeacherQuestionBankTopicsResponse,
} from "@bujhchi/contracts";
import {
  parseCreateTeacherAssignmentFromBankRequest,
  parseGenerateTeacherBankSetRequest,
  parseTeacherBankQuestionDetailsRequest,
} from "@bujhchi/contracts";
import type { Json } from "@bujhchi/db";

import { errorResponse, getClientIp, jsonResponse, readJson, requestContext } from "../api/http";
import {
  beginIdempotentRequest,
  finishIdempotentRequest,
  getIdempotencyKey,
  hashRequestBody,
} from "../api/idempotency";
import type { BearerSessionResult } from "../api/require-bearer-session";
import { requireBearerTeacherSession } from "../api/require-bearer-session";
import type { RateLimitResult } from "../api/rate-limit";
import { checkRateLimit } from "../api/rate-limit";
import { createServiceSupabaseClient } from "../api/supabase";
import { createQuestionBankAssignmentFromBank } from "./question-bank-assignment";
import {
  generateQuestionSet,
  getQuestionPdfSignedUrl,
  getQuestionsFull,
  listSubjects,
  listTopics,
} from "./question-bank";

const READ_LIMIT = 240;
const WRITE_LIMIT = 30;
const RATE_WINDOW_MS = 60_000;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function rateLimitedResponse(requestId: string, rateLimit: RateLimitResult): Response {
  return errorResponse(
    "RATE_LIMIT_EXCEEDED",
    "Too many question-bank requests. Please try again shortly.",
    429,
    requestId,
    rateLimit,
    undefined,
    { "Retry-After": String(rateLimit.retryAfterSeconds ?? 1) },
  );
}

function authErrorResponse(
  auth: Extract<BearerSessionResult, { ok: false }>,
  requestId: string,
  rateLimit: RateLimitResult,
): Response {
  return errorResponse(
    auth.reason === "forbidden" ? "FORBIDDEN" : "UNAUTHORIZED",
    auth.reason === "forbidden"
      ? "Only teachers can use the question bank."
      : "Authentication is required.",
    auth.reason === "forbidden" ? 403 : 401,
    requestId,
    rateLimit,
  );
}

async function requireTeacher(
  request: Request,
  requestId: string,
  rateLimit: RateLimitResult,
): Promise<Extract<BearerSessionResult, { ok: true }> | Response> {
  const auth = await requireBearerTeacherSession(request, ["teacher"]);
  if (!auth.ok) {
    return authErrorResponse(auth, requestId, rateLimit);
  }
  return auth;
}

function limitFor(
  request: Request,
  key: string,
  limit: number,
): { requestId: string; rateLimit: RateLimitResult } {
  const context = requestContext(request);
  return {
    requestId: context.requestId,
    rateLimit: checkRateLimit(key, getClientIp(request), limit, RATE_WINDOW_MS),
  };
}

export async function handleTeacherQuestionBankSubjects(request: Request): Promise<Response> {
  const { requestId, rateLimit } = limitFor(request, "teacher:question-bank-subjects", READ_LIMIT);
  try {
    if (!rateLimit.allowed) return rateLimitedResponse(requestId, rateLimit);
    const auth = await requireTeacher(request, requestId, rateLimit);
    if (auth instanceof Response) return auth;

    const body: TeacherQuestionBankSubjectsResponse = { subjects: await listSubjects() };
    return jsonResponse(body, 200, requestId, rateLimit);
  } catch {
    return errorResponse("INTERNAL_ERROR", "An unexpected error occurred.", 500, requestId, rateLimit);
  }
}

export async function handleTeacherQuestionBankTopics(request: Request): Promise<Response> {
  const { requestId, rateLimit } = limitFor(request, "teacher:question-bank-topics", READ_LIMIT);
  try {
    if (!rateLimit.allowed) return rateLimitedResponse(requestId, rateLimit);
    const auth = await requireTeacher(request, requestId, rateLimit);
    if (auth instanceof Response) return auth;

    const url = new URL(request.url);
    const board = url.searchParams.get("board")?.trim() ?? "";
    const subject = url.searchParams.get("subject")?.trim() ?? "";
    if (!board || !subject) {
      return errorResponse("VALIDATION_FAILED", "Choose a board and subject first.", 400, requestId, rateLimit);
    }

    const body: TeacherQuestionBankTopicsResponse = { topics: await listTopics(board, subject) };
    return jsonResponse(body, 200, requestId, rateLimit);
  } catch {
    return errorResponse("INTERNAL_ERROR", "An unexpected error occurred.", 500, requestId, rateLimit);
  }
}

export async function handleTeacherQuestionBankGenerate(request: Request): Promise<Response> {
  const { requestId, rateLimit } = limitFor(request, "teacher:question-bank-generate", READ_LIMIT);
  try {
    if (!rateLimit.allowed) return rateLimitedResponse(requestId, rateLimit);
    const auth = await requireTeacher(request, requestId, rateLimit);
    if (auth instanceof Response) return auth;

    const parsed = parseGenerateTeacherBankSetRequest(await readJson(request));
    if (!parsed.success) {
      return errorResponse(
        "VALIDATION_FAILED",
        "Question generation request is invalid.",
        400,
        requestId,
        rateLimit,
        parsed.details,
      );
    }

    const generated = await generateQuestionSet({
      teacherId: auth.teacherId,
      topicId: parsed.data.topic_id,
      count: parsed.data.count,
      excludeIds: parsed.data.exclude_ids ?? [],
    });

    if (generated.available === 0) {
      return errorResponse("VALIDATION_FAILED", "This topic has no active questions yet.", 422, requestId, rateLimit);
    }
    if (generated.questions.length < parsed.data.count) {
      return errorResponse(
        "VALIDATION_FAILED",
        `Only ${generated.available} questions are available in this topic.`,
        422,
        requestId,
        rateLimit,
      );
    }

    const body: GenerateTeacherBankSetResponse = generated;
    return jsonResponse(body, 200, requestId, rateLimit);
  } catch {
    return errorResponse("INTERNAL_ERROR", "An unexpected error occurred.", 500, requestId, rateLimit);
  }
}

export async function handleTeacherQuestionBankDetails(request: Request): Promise<Response> {
  const { requestId, rateLimit } = limitFor(request, "teacher:question-bank-details", READ_LIMIT);
  try {
    if (!rateLimit.allowed) return rateLimitedResponse(requestId, rateLimit);
    const auth = await requireTeacher(request, requestId, rateLimit);
    if (auth instanceof Response) return auth;

    const parsed = parseTeacherBankQuestionDetailsRequest(await readJson(request));
    if (!parsed.success) {
      return errorResponse(
        "VALIDATION_FAILED",
        "Question preview request is invalid.",
        400,
        requestId,
        rateLimit,
        parsed.details,
      );
    }

    const questions = await getQuestionsFull(parsed.data.question_ids);
    const body: TeacherBankQuestionDetailsResponse = {
      questions: questions.map((question) => ({
        id: question.id,
        label:
          typeof question.source_meta?.question_label === "string" &&
          question.source_meta.question_label.trim().length > 0
            ? question.source_meta.question_label.trim()
            : "Question",
        year:
          typeof question.source_meta?.year === "string" && question.source_meta.year.trim().length > 0
            ? question.source_meta.year.trim()
            : null,
        session:
          typeof question.source_meta?.session === "string" && question.source_meta.session.trim().length > 0
            ? question.source_meta.session.trim()
            : null,
        questionText: question.question_text,
        markSchemeText: question.mark_scheme_text,
        maxMarks: question.max_marks,
        hasDiagram: Boolean(question.question_storage_path),
      })),
    };
    return jsonResponse(body, 200, requestId, rateLimit);
  } catch {
    return errorResponse("INTERNAL_ERROR", "An unexpected error occurred.", 500, requestId, rateLimit);
  }
}

export async function handleTeacherQuestionBankPdf(request: Request, questionId: string): Promise<Response> {
  const { requestId, rateLimit } = limitFor(request, "teacher:question-bank-pdf", READ_LIMIT);
  try {
    if (!rateLimit.allowed) return rateLimitedResponse(requestId, rateLimit);
    const auth = await requireTeacher(request, requestId, rateLimit);
    if (auth instanceof Response) return auth;

    if (!UUID_PATTERN.test(questionId)) {
      return errorResponse("QUESTION_PDF_NOT_FOUND", "Question PDF was not found.", 404, requestId, rateLimit);
    }

    const signedUrl = await getQuestionPdfSignedUrl(questionId);
    if (!signedUrl) {
      return errorResponse("QUESTION_PDF_NOT_FOUND", "Question PDF was not found.", 404, requestId, rateLimit);
    }

    const body: TeacherQuestionBankPdfResponse = { question_id: questionId, signed_url: signedUrl };
    return jsonResponse(body, 200, requestId, rateLimit);
  } catch {
    return errorResponse("INTERNAL_ERROR", "An unexpected error occurred.", 500, requestId, rateLimit);
  }
}

export async function handleTeacherQuestionBankCreateAssignment(request: Request): Promise<Response> {
  const { requestId, rateLimit } = limitFor(request, "teacher:question-bank-create", WRITE_LIMIT);
  try {
    if (!rateLimit.allowed) return rateLimitedResponse(requestId, rateLimit);
    const auth = await requireTeacher(request, requestId, rateLimit);
    if (auth instanceof Response) return auth;

    const parsed = parseCreateTeacherAssignmentFromBankRequest(await readJson(request));
    if (!parsed.success) {
      return errorResponse(
        "VALIDATION_FAILED",
        "Assignment request is invalid.",
        400,
        requestId,
        rateLimit,
        parsed.details,
      );
    }

    const service = createServiceSupabaseClient();
    // Scope idempotency per teacher so two teachers reusing the same client
    // idempotency key can never collide and replay each other's response.
    const scope = `POST:/api/v1/teacher/question-bank/assignments:${auth.teacherId}`;
    const requestHash = hashRequestBody(parsed.data);
    const idempotencyKey = getIdempotencyKey(request);
    const idempotency = await beginIdempotentRequest(service, scope, idempotencyKey, requestHash);
    const idempotencyFailure = idempotencyErrorResponse(idempotency, requestId, rateLimit);
    if (idempotencyFailure) return idempotencyFailure;
    if (idempotency.status === "replay") {
      return jsonResponse(idempotency.responseBody, idempotency.responseStatus, requestId, rateLimit);
    }

    const result = await createQuestionBankAssignmentFromBank({
      supabase: auth.supabase,
      teacherId: auth.teacherId,
      title: parsed.data.title,
      subject: parsed.data.subject,
      topicId: parsed.data.topic_id,
      questionIds: parsed.data.question_ids,
    });

    if (!result.ok) {
      const mapped = mapCreateError(result.code);
      const body = {
        error: {
          code: mapped.code,
          message: result.message,
          request_id: requestId,
        },
      };
      await finishIdempotentRequest(
        service,
        scope,
        idempotencyKey,
        "failed",
        mapped.status,
        body as unknown as Json,
      );
      return jsonResponse(body, mapped.status, requestId, rateLimit);
    }

    const body: CreateTeacherAssignmentFromBankResponse = {
      assignment_id: result.assignmentId,
      status: "ready",
    };
    await finishIdempotentRequest(
      service,
      scope,
      idempotencyKey,
      "succeeded",
      201,
      body as unknown as Json,
      "assignments",
      result.assignmentId,
    );
    return jsonResponse(body, 201, requestId, rateLimit);
  } catch {
    return errorResponse("INTERNAL_ERROR", "An unexpected error occurred.", 500, requestId, rateLimit);
  }
}

function idempotencyErrorResponse(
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

function mapCreateError(code: string): { code: "FORBIDDEN" | "VALIDATION_FAILED" | "INTERNAL_ERROR"; status: number } {
  if (code === "active_plan_required") {
    return { code: "FORBIDDEN", status: 403 };
  }
  if (["missing_selection", "topic_not_found", "question_not_found", "mark_scheme_missing"].includes(code)) {
    return { code: "VALIDATION_FAILED", status: 422 };
  }
  return { code: "INTERNAL_ERROR", status: 500 };
}
