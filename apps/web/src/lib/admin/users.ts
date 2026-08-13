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
import { adminCreationEnabled } from "../auth/founder-admin";
import { errorBody, idempotencyErrorResponse, verifyStepUp } from "./mutation-helpers";

// Block 39 — POST /api/v1/admin/users.
//
// An existing step-up'd admin creates a subsequent admin. The auth.users row is
// created with the service-role auth admin API, then bound to an admin role +
// admin_users profile + audit atomically by admin_create_admin_user. If the RPC
// fails we best-effort delete the just-created auth user so a retry is clean.

const CREATE_LIMIT = 10;
const RATE_WINDOW_MS = 60_000;
const SCOPE_PREFIX = "admin.users";

export async function handleCreateAdminUser(request: Request): Promise<Response> {
  const context = requestContext(request);
  const rateLimit = checkRateLimit("admin:users", getClientIp(request), CREATE_LIMIT, RATE_WINDOW_MS);

  try {
    return await handleCreateAdminUserRequest(request, context.requestId, rateLimit);
  } catch {
    return errorResponse("INTERNAL_ERROR", "An unexpected error occurred.", 500, context.requestId, rateLimit);
  }
}

async function handleCreateAdminUserRequest(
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

  // Creating subsequent admins is disabled by default; the first admin is the
  // bootstrap-script path. Enable only by explicitly setting
  // ADMIN_ALLOW_ADMIN_CREATION=true. The caller is already founder-gated by
  // requireBearerAdminSession below.
  if (!adminCreationEnabled()) {
    return errorResponse(
      "ADMIN_CREATION_DISABLED",
      "Admin creation is disabled. Use the bootstrap script for the first admin.",
      403,
      requestId,
      rateLimit,
    );
  }

  const auth = await requireBearerAdminSession(request);
  if (!auth.ok) {
    return errorResponse(
      auth.reason === "forbidden" ? "FORBIDDEN" : "UNAUTHORIZED",
      auth.reason === "forbidden" ? "Only active admins can create admins." : "Authentication is required.",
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
    return errorResponse("VALIDATION_FAILED", "Admin creation request is invalid.", 400, requestId, rateLimit);
  }

  const service = createServiceSupabaseClient();
  const scope = `${SCOPE_PREFIX}:${auth.adminUserId}`;
  // The idempotency body hash excludes the password so a replay matches without
  // logging the secret into the request hash input.
  const requestHash = hashRequestBody({ email: parsed.email, full_name: parsed.full_name });
  const idempotencyKey = getIdempotencyKey(request);
  const idempotency = await beginIdempotentRequest(service, scope, idempotencyKey, requestHash);

  const idempotencyFailure = idempotencyErrorResponse(idempotency, requestId, rateLimit);
  if (idempotencyFailure) return idempotencyFailure;
  if (idempotency.status === "replay") {
    return jsonResponse(idempotency.responseBody, idempotency.responseStatus, requestId, rateLimit);
  }

  const created = await service.auth.admin.createUser({
    email: parsed.email,
    password: parsed.password,
    email_confirm: true,
  });
  if (created.error || !created.data.user) {
    const body = errorBody("ADMIN_EMAIL_TAKEN", "That email is already registered.", requestId);
    await finishIdempotentRequest(service, scope, idempotencyKey, "failed", 409, body);
    return jsonResponse(body, 409, requestId, rateLimit);
  }

  const newAuthUserId = created.data.user.id;

  const rpc = await service.rpc("admin_create_admin_user", {
    p_actor_admin_user_id: auth.adminUserId,
    p_new_auth_user_id: newAuthUserId,
    p_full_name: parsed.full_name,
    p_email: parsed.email,
  } satisfies Database["public"]["Functions"]["admin_create_admin_user"]["Args"]);

  if (rpc.error) {
    // Roll back the orphaned auth user so the email is free to retry.
    await service.auth.admin.deleteUser(newAuthUserId).catch(() => undefined);
    if (rpc.error.code === "P3904") {
      const body = errorBody("ADMIN_EMAIL_TAKEN", "That admin already exists.", requestId);
      await finishIdempotentRequest(service, scope, idempotencyKey, "failed", 409, body);
      return jsonResponse(body, 409, requestId, rateLimit);
    }
    throw rpc.error;
  }

  const row = (rpc.data?.[0] ?? null) as { admin_user_id: string; audit_log_id: string } | null;
  if (!row) throw new Error("admin_create_admin_user returned no row");

  const responseBody = {
    admin_user_id: row.admin_user_id,
    email: parsed.email,
    admin_audit_log_id: row.audit_log_id,
  };

  await finishIdempotentRequest(
    service,
    scope,
    idempotencyKey,
    "succeeded",
    201,
    responseBody as unknown as Json,
    "admin_users",
    row.admin_user_id,
  );
  return jsonResponse(responseBody, 201, requestId, rateLimit);
}

function parseBody(
  body: unknown,
): { email: string; password: string; full_name: string } | null {
  if (!body || typeof body !== "object") return null;
  const email = (body as { email?: unknown }).email;
  const password = (body as { password?: unknown }).password;
  const fullName = (body as { full_name?: unknown }).full_name;

  if (typeof email !== "string" || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) return null;
  if (typeof password !== "string" || password.length < 8) return null;
  if (typeof fullName !== "string" || fullName.trim().length === 0) return null;
  return { email: email.trim().toLowerCase(), password, full_name: fullName.trim() };
}
