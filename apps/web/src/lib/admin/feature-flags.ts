import type { Database, Json } from "@bujhchi/db";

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

// Block 39 — POST /api/v1/admin/feature-flags.
//
// Admin toggles a per-teacher feature flag (Block 36's `real_grading` canary).
// Same Bearer + step-up + idempotency gate as the Block 35 admin mutations;
// the upsert + audit row are atomic in admin_set_teacher_feature_flag.

const FLAG_LIMIT = 30;
const RATE_WINDOW_MS = 60_000;
const SCOPE_PREFIX = "admin.feature-flags";
const ALLOWED_FLAG_KEYS = new Set(["real_grading"]);

export async function handleSetFeatureFlag(request: Request): Promise<Response> {
  const context = requestContext(request);
  const rateLimit = checkRateLimit("admin:feature-flags", getClientIp(request), FLAG_LIMIT, RATE_WINDOW_MS);

  try {
    return await handleSetFeatureFlagRequest(request, context.requestId, rateLimit);
  } catch {
    return errorResponse("INTERNAL_ERROR", "An unexpected error occurred.", 500, context.requestId, rateLimit);
  }
}

async function handleSetFeatureFlagRequest(
  request: Request,
  requestId: string,
  rateLimit: RateLimitResult,
): Promise<Response> {
  if (!rateLimit.allowed) {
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

  const auth = await requireBearerAdminSession(request);
  if (!auth.ok) {
    return errorResponse(
      auth.reason === "forbidden" ? "FORBIDDEN" : "UNAUTHORIZED",
      auth.reason === "forbidden" ? "Only active admins can change feature flags." : "Authentication is required.",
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
    return errorResponse("VALIDATION_FAILED", "Feature flag request is invalid.", 400, requestId, rateLimit);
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

  const rpc = await service.rpc("admin_set_teacher_feature_flag", {
    p_admin_user_id: auth.adminUserId,
    p_teacher_id: parsed.teacher_id,
    p_flag_key: parsed.flag_key,
    p_enabled: parsed.enabled,
  } satisfies Database["public"]["Functions"]["admin_set_teacher_feature_flag"]["Args"]);

  if (rpc.error) {
    if (rpc.error.code === "P3901") {
      const body = errorBody("TEACHER_NOT_FOUND", "Target teacher was not found.", requestId);
      await finishIdempotentRequest(service, scope, idempotencyKey, "failed", 404, body);
      return jsonResponse(body, 404, requestId, rateLimit);
    }
    throw rpc.error;
  }

  const row = (rpc.data?.[0] ?? null) as
    | { flag_id: string; audit_log_id: string }
    | null;
  if (!row) throw new Error("admin_set_teacher_feature_flag returned no row");

  const responseBody = {
    flag_id: row.flag_id,
    teacher_id: parsed.teacher_id,
    flag_key: parsed.flag_key,
    enabled: parsed.enabled,
    admin_audit_log_id: row.audit_log_id,
  };

  await finishIdempotentRequest(
    service,
    scope,
    idempotencyKey,
    "succeeded",
    200,
    responseBody as unknown as Json,
    "teacher_feature_flags",
    row.flag_id,
  );
  return jsonResponse(responseBody, 200, requestId, rateLimit);
}

function parseBody(
  body: unknown,
): { teacher_id: string; flag_key: string; enabled: boolean } | null {
  if (!body || typeof body !== "object") return null;
  const teacherId = (body as { teacher_id?: unknown }).teacher_id;
  const flagKey = (body as { flag_key?: unknown }).flag_key;
  const enabled = (body as { enabled?: unknown }).enabled;

  if (typeof teacherId !== "string" || teacherId.trim().length === 0) return null;
  if (typeof flagKey !== "string" || !ALLOWED_FLAG_KEYS.has(flagKey)) return null;
  if (typeof enabled !== "boolean") return null;
  return { teacher_id: teacherId, flag_key: flagKey, enabled };
}
