import type { Database, Json } from "@bujhchi/db";

import type { ApiErrorCode } from "../api/errors";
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

// Block 39 — POST /api/v1/admin/dead-letters/:msg_id/{dismiss,retry}.
//
// Dismiss removes a dead-letter message + audit. Retry reopens the run for the
// one answer, re-enqueues its grading job, removes the dead-letter, and audits.
// Same Bearer + step-up + idempotency gate as the other admin mutations.

const ACTION_LIMIT = 30;
const RATE_WINDOW_MS = 60_000;

type Action = "dismiss" | "retry";

export function handleDismissDeadLetter(request: Request, msgId: string): Promise<Response> {
  return handleAction(request, msgId, "dismiss");
}

export function handleRetryDeadLetter(request: Request, msgId: string): Promise<Response> {
  return handleAction(request, msgId, "retry");
}

async function handleAction(request: Request, msgIdRaw: string, action: Action): Promise<Response> {
  const context = requestContext(request);
  const rateLimit = checkRateLimit(`admin:dead-letters:${action}`, getClientIp(request), ACTION_LIMIT, RATE_WINDOW_MS);

  try {
    return await handleActionRequest(request, msgIdRaw, action, context.requestId, rateLimit);
  } catch {
    return errorResponse("INTERNAL_ERROR", "An unexpected error occurred.", 500, context.requestId, rateLimit);
  }
}

async function handleActionRequest(
  request: Request,
  msgIdRaw: string,
  action: Action,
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
      auth.reason === "forbidden" ? "Only active admins can manage dead-letters." : "Authentication is required.",
      auth.reason === "forbidden" ? 403 : 401,
      requestId,
      rateLimit,
    );
  }

  if (!verifyStepUp(request, auth.adminUserId)) {
    return errorResponse("STEP_UP_REQUIRED", "A valid X-Step-Up-Token is required.", 401, requestId, rateLimit);
  }

  const msgId = parseMsgId(msgIdRaw);
  const reason = parseReason(await readJson(request));
  if (msgId === null || reason === null) {
    return errorResponse("VALIDATION_FAILED", "Dead-letter action request is invalid.", 400, requestId, rateLimit);
  }

  const service = createServiceSupabaseClient();
  const scope = `admin.dead-letters.${action}:${auth.adminUserId}`;
  const requestHash = hashRequestBody({ msg_id: msgId, reason });
  const idempotencyKey = getIdempotencyKey(request);
  const idempotency = await beginIdempotentRequest(service, scope, idempotencyKey, requestHash);

  const idempotencyFailure = idempotencyErrorResponse(idempotency, requestId, rateLimit);
  if (idempotencyFailure) return idempotencyFailure;
  if (idempotency.status === "replay") {
    return jsonResponse(idempotency.responseBody, idempotency.responseStatus, requestId, rateLimit);
  }

  const rpc =
    action === "dismiss"
      ? await service.rpc("admin_dismiss_dead_letter_grading_job", {
          p_admin_user_id: auth.adminUserId,
          p_msg_id: msgId,
          p_reason: reason,
        } satisfies Database["public"]["Functions"]["admin_dismiss_dead_letter_grading_job"]["Args"])
      : await service.rpc("admin_retry_dead_letter_grading_job", {
          p_admin_user_id: auth.adminUserId,
          p_msg_id: msgId,
          p_reason: reason,
        } satisfies Database["public"]["Functions"]["admin_retry_dead_letter_grading_job"]["Args"]);

  if (rpc.error) {
    const mapped = mapRpcError(rpc.error.code);
    if (mapped) {
      const body = errorBody(mapped.code, mapped.message, requestId);
      await finishIdempotentRequest(service, scope, idempotencyKey, "failed", mapped.status, body);
      return jsonResponse(body, mapped.status, requestId, rateLimit);
    }
    throw rpc.error;
  }

  const row = (rpc.data?.[0] ?? null) as Record<string, unknown> | null;
  if (!row) throw new Error(`${action} dead-letter returned no row`);

  const responseBody =
    action === "dismiss"
      ? { dismissed: true, msg_id: msgId, admin_audit_log_id: row.audit_log_id }
      : {
          retried: true,
          msg_id: msgId,
          run_id: row.run_id,
          run_status: row.run_status,
          pending_count: row.pending_count,
          admin_audit_log_id: row.audit_log_id,
        };

  await finishIdempotentRequest(
    service,
    scope,
    idempotencyKey,
    "succeeded",
    200,
    responseBody as unknown as Json,
  );
  return jsonResponse(responseBody, 200, requestId, rateLimit);
}

function mapRpcError(
  code: string | undefined,
): { code: ApiErrorCode; message: string; status: number } | null {
  if (code === "P3903") {
    return { code: "DEAD_LETTER_NOT_FOUND", message: "That dead-letter message was not found.", status: 404 };
  }
  if (code === "P3902") {
    return {
      code: "DEAD_LETTER_NOT_RETRYABLE",
      message: "That dead-letter job cannot be retried.",
      status: 409,
    };
  }
  return null;
}

function parseMsgId(raw: string): number | null {
  if (!/^\d+$/.test(raw)) return null;
  const value = Number(raw);
  return Number.isSafeInteger(value) && value > 0 ? value : null;
}

function parseReason(body: unknown): string | null {
  if (!body || typeof body !== "object") return null;
  const reason = (body as { reason?: unknown }).reason;
  if (typeof reason !== "string" || reason.trim().length === 0) return null;
  return reason.trim().slice(0, 500);
}
