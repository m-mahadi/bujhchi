import { randomUUID } from "node:crypto";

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

// POST /api/v1/admin/plan-grants — founder-admin grants a teacher active beta
// plan access (NOT credits; that stays the credit-grants path).
//
// The active-plan gate (packages/credits: status='active' AND started_at<=now<
// expires_at; question-bank assignment creation) flips on the moment one active
// `teacher_plan_periods` row exists. Granting beta access = inserting one such
// row exactly as the SSLCOMMERZ webhook does, but with included_credits_granted=0
// (access only, no bundled credit lot) and no purchase order.
//
// No migration: a service-role insert of one `teacher_plan_periods` row plus one
// append-only `admin_audit_logs` row (plan row best-effort deleted if the audit
// write fails so we never keep an unaudited grant). The surrounding idempotency
// key stops a retry from stacking a second plan period.

const GRANT_LIMIT = 30;
const RATE_WINDOW_MS = 60_000;
const SCOPE_PREFIX = "admin.plan-grants";

const DEFAULT_VALIDITY_DAYS = 30;
const VALIDITY_DAYS_MAX = 365;
const REASON_MAX = 500;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function handleCreatePlanGrant(request: Request): Promise<Response> {
  const context = requestContext(request);
  const rateLimit = checkRateLimit("admin:plan-grants", getClientIp(request), GRANT_LIMIT, RATE_WINDOW_MS);

  try {
    return await handleCreatePlanGrantRequest(request, context.requestId, rateLimit);
  } catch {
    return errorResponse("INTERNAL_ERROR", "An unexpected error occurred.", 500, context.requestId, rateLimit);
  }
}

async function handleCreatePlanGrantRequest(
  request: Request,
  requestId: string,
  rateLimit: RateLimitResult,
): Promise<Response> {
  if (!rateLimit.allowed) {
    return errorResponse(
      "RATE_LIMIT_EXCEEDED",
      "Too many grant requests. Please try again shortly.",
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
      auth.reason === "forbidden" ? "Only the founder admin can grant plan access." : "Authentication is required.",
      auth.reason === "forbidden" ? 403 : 401,
      requestId,
      rateLimit,
    );
  }

  if (!verifyStepUp(request, auth.adminUserId)) {
    return errorResponse("STEP_UP_REQUIRED", "A valid X-Step-Up-Token is required.", 401, requestId, rateLimit);
  }

  const parsed = parseGrantBody(await readJson(request));
  if (!parsed) {
    return errorResponse("VALIDATION_FAILED", "Plan grant request is invalid.", 400, requestId, rateLimit);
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

  const teacher = await service.from("teachers").select("id").eq("id", parsed.teacher_id).maybeSingle();
  if (teacher.error) throw teacher.error;
  if (!teacher.data) {
    const body = errorBody("TEACHER_NOT_FOUND", "Target teacher was not found.", requestId);
    await finishIdempotentRequest(service, scope, idempotencyKey, "failed", 404, body);
    return jsonResponse(body, 404, requestId, rateLimit);
  }

  const now = new Date();
  const expiresAt = new Date(now.getTime() + parsed.validity_days * 24 * 60 * 60 * 1000);
  const planPeriodId = randomUUID();

  const insertedPlan = await service.from("teacher_plan_periods").insert({
    id: planPeriodId,
    teacher_id: parsed.teacher_id,
    started_at: now.toISOString(),
    expires_at: expiresAt.toISOString(),
    status: "active",
    included_credits_granted: 0,
    purchase_order_id: null,
  });
  if (insertedPlan.error) throw insertedPlan.error;

  const audit = await service
    .from("admin_audit_logs")
    .insert({
      admin_user_id: auth.adminUserId,
      action_type: "plan_access_grant",
      target_entity_type: "teacher",
      target_entity_id: parsed.teacher_id,
      notes: parsed.reason,
      metadata: {
        plan_period_id: planPeriodId,
        validity_days: parsed.validity_days,
        expires_at: expiresAt.toISOString(),
        reason: parsed.reason,
      } as Json,
    })
    .select("id")
    .single();

  if (audit.error || !audit.data) {
    // Fail loudly: never keep an unaudited grant. The fresh plan period is
    // referenced by nothing yet, so a best-effort delete cleans up before 500.
    await service.from("teacher_plan_periods").delete().eq("id", planPeriodId);
    throw audit.error ?? new Error("plan_access_grant audit insert returned no row");
  }

  const responseBody = {
    plan_period_id: planPeriodId,
    expires_at: expiresAt.toISOString(),
    validity_days: parsed.validity_days,
    audit_log_id: audit.data.id,
  };

  await finishIdempotentRequest(
    service,
    scope,
    idempotencyKey,
    "succeeded",
    201,
    responseBody as unknown as Json,
    "teacher_plan_periods",
    planPeriodId,
  );
  return jsonResponse(responseBody, 201, requestId, rateLimit);
}

function parseGrantBody(
  body: unknown,
): { teacher_id: string; validity_days: number; reason: string } | null {
  if (!body || typeof body !== "object") return null;
  const teacherId = (body as { teacher_id?: unknown }).teacher_id;
  const reason = (body as { reason?: unknown }).reason;
  const validityDays = (body as { validity_days?: unknown }).validity_days;

  if (typeof teacherId !== "string" || !UUID_RE.test(teacherId.trim())) return null;
  if (typeof reason !== "string" || reason.trim().length === 0 || reason.trim().length > REASON_MAX) return null;

  let validity = DEFAULT_VALIDITY_DAYS;
  if (validityDays !== undefined && validityDays !== null) {
    if (typeof validityDays !== "number" || !Number.isInteger(validityDays) || validityDays <= 0 || validityDays > VALIDITY_DAYS_MAX) {
      return null;
    }
    validity = validityDays;
  }

  return { teacher_id: teacherId.trim(), validity_days: validity, reason: reason.trim() };
}
