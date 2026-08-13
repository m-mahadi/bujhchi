import type { Database, Json } from "@bujhchi/db";

import { errorResponse, getClientIp, jsonResponse, readJson, requestContext } from "../api/http";
import {
  beginIdempotentRequest,
  finishIdempotentRequest,
  getIdempotencyKey,
  hashRequestBody,
} from "../api/idempotency";
import { requireBearerAdminSession } from "../api/require-bearer-session";
import { checkRateLimit } from "../api/rate-limit";
import { createServiceSupabaseClient } from "../api/supabase";
import { PLATFORM_SETTINGS_ID, readSelfPracticeEnabled } from "../self-practice/release-gate";
import { idempotencyErrorResponse, verifyStepUp } from "./mutation-helpers";

const LIMIT = 30;
const WINDOW_MS = 60_000;

export async function handleGetPlatformSettings(request: Request): Promise<Response> {
  const context = requestContext(request);
  const rateLimit = checkRateLimit("admin:platform-settings:get", getClientIp(request), LIMIT, WINDOW_MS);

  try {
    if (!rateLimit.allowed) {
      return errorResponse("RATE_LIMIT_EXCEEDED", "Too many requests.", 429, context.requestId, rateLimit);
    }
    const auth = await requireBearerAdminSession(request);
    if (!auth.ok) {
      return errorResponse(
        auth.reason === "forbidden" ? "FORBIDDEN" : "UNAUTHORIZED",
        "Only active admins can read platform settings.",
        auth.reason === "forbidden" ? 403 : 401,
        context.requestId,
        rateLimit,
      );
    }
    const enabled = await readSelfPracticeEnabled(createServiceSupabaseClient());
    return jsonResponse({ self_practice_enabled: enabled }, 200, context.requestId, rateLimit);
  } catch {
    return errorResponse("INTERNAL_ERROR", "An unexpected error occurred.", 500, context.requestId, rateLimit);
  }
}

export async function handleSetPlatformSettings(request: Request): Promise<Response> {
  const context = requestContext(request);
  const rateLimit = checkRateLimit("admin:platform-settings:set", getClientIp(request), LIMIT, WINDOW_MS);

  try {
    if (!rateLimit.allowed) {
      return errorResponse("RATE_LIMIT_EXCEEDED", "Too many requests.", 429, context.requestId, rateLimit);
    }
    const auth = await requireBearerAdminSession(request);
    if (!auth.ok) {
      return errorResponse(
        auth.reason === "forbidden" ? "FORBIDDEN" : "UNAUTHORIZED",
        "Only active admins can change platform settings.",
        auth.reason === "forbidden" ? 403 : 401,
        context.requestId,
        rateLimit,
      );
    }
    if (!verifyStepUp(request, auth.adminUserId)) {
      return errorResponse("STEP_UP_REQUIRED", "A valid X-Step-Up-Token is required.", 401, context.requestId, rateLimit);
    }

    const raw = await readJson(request);
    const enabled = raw && typeof raw === "object"
      ? (raw as { self_practice_enabled?: unknown }).self_practice_enabled
      : undefined;
    if (typeof enabled !== "boolean") {
      return errorResponse("VALIDATION_FAILED", "self_practice_enabled must be a boolean.", 400, context.requestId, rateLimit);
    }

    const service = createServiceSupabaseClient();
    const scope = `admin.platform-settings:${auth.adminUserId}`;
    const body = { self_practice_enabled: enabled };
    const key = getIdempotencyKey(request);
    const idempotency = await beginIdempotentRequest(service, scope, key, hashRequestBody(body));
    const failure = idempotencyErrorResponse(idempotency, context.requestId, rateLimit);
    if (failure) return failure;
    if (idempotency.status === "replay") {
      return jsonResponse(idempotency.responseBody, idempotency.responseStatus, context.requestId, rateLimit);
    }

    const rpc = await service.rpc("admin_set_self_practice_enabled", {
      p_admin_user_id: auth.adminUserId,
      p_enabled: enabled,
    } satisfies Database["public"]["Functions"]["admin_set_self_practice_enabled"]["Args"]);
    if (rpc.error) throw rpc.error;
    const row = rpc.data?.[0];
    if (!row) throw new Error("admin_set_self_practice_enabled returned no row");

    const responseBody = {
      self_practice_enabled: row.self_practice_enabled,
      admin_audit_log_id: row.audit_log_id,
    };
    await finishIdempotentRequest(
      service,
      scope,
      key,
      "succeeded",
      200,
      responseBody as unknown as Json,
      "platform_settings",
      PLATFORM_SETTINGS_ID,
    );
    return jsonResponse(responseBody, 200, context.requestId, rateLimit);
  } catch {
    return errorResponse("INTERNAL_ERROR", "An unexpected error occurred.", 500, context.requestId, rateLimit);
  }
}
