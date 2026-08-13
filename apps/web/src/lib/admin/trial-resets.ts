import type { Json } from "@bujhchi/db";

import { errorResponse, getClientIp, jsonResponse, readJson, requestContext } from "../api/http";
import {
  beginIdempotentRequest,
  finishIdempotentRequest,
  getIdempotencyKey,
  hashRequestBody,
} from "../api/idempotency";
import type { RateLimitResult } from "../api/rate-limit";
import { checkRateLimit } from "../api/rate-limit";
import { requireBearerAdminSession } from "../api/require-bearer-session";
import { createServiceSupabaseClient } from "../api/supabase";
import { errorBody, idempotencyErrorResponse, verifyStepUp } from "./mutation-helpers";

// POST /api/v1/admin/trial-resets — founder-admin restores a student's one-time
// self-practice trial.
//
// By design (migration 031 / design 11 §10) a failed self-practice setup does
// NOT auto-reset `students.has_used_trial` — "the student must contact admin
// support". This is that support path: clear the flag so the student can retry
// the free trial. `private.enforce_student_profile_client_update` (migration 009)
// exempts the service role, so the service-role write is permitted.
//
// No migration: a service-role UPDATE of `students.has_used_trial` plus one
// append-only `admin_audit_logs` row. If the audit write fails we restore the
// prior flag value and surface 500 (never an unaudited reset). The idempotency
// key makes a retry a clean no-op replay.

const RESET_LIMIT = 30;
const RATE_WINDOW_MS = 60_000;
const SCOPE_PREFIX = "admin.trial-resets";
const REASON_MAX = 500;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function handleCreateTrialReset(request: Request): Promise<Response> {
  const context = requestContext(request);
  const rateLimit = checkRateLimit("admin:trial-resets", getClientIp(request), RESET_LIMIT, RATE_WINDOW_MS);

  try {
    return await handleCreateTrialResetRequest(request, context.requestId, rateLimit);
  } catch {
    return errorResponse("INTERNAL_ERROR", "An unexpected error occurred.", 500, context.requestId, rateLimit);
  }
}

async function handleCreateTrialResetRequest(
  request: Request,
  requestId: string,
  rateLimit: RateLimitResult,
): Promise<Response> {
  if (!rateLimit.allowed) {
    return errorResponse(
      "RATE_LIMIT_EXCEEDED",
      "Too many reset requests. Please try again shortly.",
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
      auth.reason === "forbidden" ? "Only the founder admin can reset trials." : "Authentication is required.",
      auth.reason === "forbidden" ? 403 : 401,
      requestId,
      rateLimit,
    );
  }

  if (!verifyStepUp(request, auth.adminUserId)) {
    return errorResponse("STEP_UP_REQUIRED", "A valid X-Step-Up-Token is required.", 401, requestId, rateLimit);
  }

  const parsed = parseBody(await readJson(request));
  if (!parsed) {
    return errorResponse("VALIDATION_FAILED", "Trial reset request is invalid.", 400, requestId, rateLimit);
  }

  const service = createServiceSupabaseClient();
  const scope = `${SCOPE_PREFIX}:${auth.adminUserId}`;
  const requestHash = hashRequestBody(parsed);
  const idempotencyKey = getIdempotencyKey(request);
  const idempotency = await beginIdempotentRequest(service, scope, idempotencyKey, requestHash);

  const idempotencyFailure = idempotencyErrorResponse(idempotency, requestId, rateLimit);
  if (idempotencyFailure) return idempotencyFailure;
  if (idempotency.status === "replay") {
    return jsonResponse(idempotency.responseBody, idempotency.responseStatus, requestId, rateLimit);
  }

  const student = await service
    .from("students")
    .select("id, has_used_trial")
    .eq("id", parsed.student_id)
    .maybeSingle();
  if (student.error) throw student.error;
  if (!student.data) {
    const body = errorBody("STUDENT_NOT_FOUND", "Target student was not found.", requestId);
    await finishIdempotentRequest(service, scope, idempotencyKey, "failed", 404, body);
    return jsonResponse(body, 404, requestId, rateLimit);
  }

  const wasUsed = student.data.has_used_trial;

  const updated = await service
    .from("students")
    .update({ has_used_trial: false })
    .eq("id", parsed.student_id);
  if (updated.error) throw updated.error;

  const audit = await service
    .from("admin_audit_logs")
    .insert({
      admin_user_id: auth.adminUserId,
      action_type: "trial_reset",
      target_entity_type: "student",
      target_entity_id: parsed.student_id,
      notes: parsed.reason,
      metadata: {
        was_used: wasUsed,
        reason: parsed.reason,
      } as Json,
    })
    .select("id")
    .single();

  if (audit.error || !audit.data) {
    // Fail loudly: restore the prior flag value so we never leave an unaudited reset.
    await service.from("students").update({ has_used_trial: wasUsed }).eq("id", parsed.student_id);
    throw audit.error ?? new Error("trial_reset audit insert returned no row");
  }

  const responseBody = {
    student_id: parsed.student_id,
    was_used: wasUsed,
    audit_log_id: audit.data.id,
  };

  await finishIdempotentRequest(
    service,
    scope,
    idempotencyKey,
    "succeeded",
    201,
    responseBody as unknown as Json,
    "students",
    parsed.student_id,
  );
  return jsonResponse(responseBody, 201, requestId, rateLimit);
}

function parseBody(body: unknown): { student_id: string; reason: string } | null {
  if (!body || typeof body !== "object") return null;
  const studentId = (body as { student_id?: unknown }).student_id;
  const reason = (body as { reason?: unknown }).reason;

  if (typeof studentId !== "string" || !UUID_RE.test(studentId.trim())) return null;
  if (typeof reason !== "string" || reason.trim().length === 0 || reason.trim().length > REASON_MAX) return null;

  return { student_id: studentId.trim(), reason: reason.trim() };
}
