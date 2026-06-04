import type { Database } from "@bujhchi/db";

import { errorResponse, getClientIp, jsonResponse, requestContext } from "../api/http";
import type { RateLimitResult } from "../api/rate-limit";
import { checkRateLimit } from "../api/rate-limit";
import { requireBearerAdminSession } from "../api/require-bearer-session";
import { createServiceSupabaseClient } from "../api/supabase";

// Block 39 - GET /api/v1/admin/dead-letters.
//
// Lists redacted grading dead-letter diagnostics for an active bearer admin.
// Mutations still require step-up; this read-only endpoint does not.

const LIST_LIMIT = 60;
const RATE_WINDOW_MS = 60_000;

export async function handleListDeadLetters(request: Request): Promise<Response> {
  const context = requestContext(request);
  const rateLimit = checkRateLimit(
    "admin:dead-letters:list",
    getClientIp(request),
    LIST_LIMIT,
    RATE_WINDOW_MS,
  );

  try {
    return await handleListDeadLettersRequest(request, context.requestId, rateLimit);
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

async function handleListDeadLettersRequest(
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
      auth.reason === "forbidden"
        ? "Only active admins can list dead-letters."
        : "Authentication is required.",
      auth.reason === "forbidden" ? 403 : 401,
      requestId,
      rateLimit,
    );
  }

  const limit = parseLimit(new URL(request.url).searchParams.get("limit"));
  const service = createServiceSupabaseClient();
  const rows = await service.rpc("admin_list_dead_letter_grading_jobs", {
    p_limit: limit,
  } satisfies Database["public"]["Functions"]["admin_list_dead_letter_grading_jobs"]["Args"]);

  if (rows.error) {
    throw rows.error;
  }

  return jsonResponse(
    {
      jobs: (rows.data ?? []).map((row) => ({
        msg_id: Number(row.msg_id),
        enqueued_at: row.enqueued_at,
        read_ct: row.read_ct,
        code: row.code,
        run_id: row.run_id,
        answer_upload_id: row.answer_upload_id,
        correlation_id: row.correlation_id,
      })),
    },
    200,
    requestId,
    rateLimit,
  );
}

function parseLimit(raw: string | null): number {
  if (!raw) return 50;
  const value = Number(raw);
  if (!Number.isInteger(value)) return 50;
  return Math.max(1, Math.min(value, 200));
}
