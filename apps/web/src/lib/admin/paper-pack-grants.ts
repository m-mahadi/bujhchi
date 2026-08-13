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

// POST /api/v1/admin/paper-pack-grants — founder-admin grants free self-practice
// papers to a student (the manual beta/free-pack path).
//
// Patterned on the Block 35 credit-grants boundary: a founder-gated admin bearer
// session + a valid X-Step-Up-Token for the same admin + an Idempotency-Key.
//
// No migration: this is a service-role insert of one `paper_packs` row plus one
// append-only `admin_audit_logs` row. Because the JS client cannot wrap the two
// inserts in a single DB transaction, we write the pack first, then the audit
// row, and best-effort delete the pack if the audit write fails so we never keep
// an unaudited entitlement. The surrounding idempotency key prevents a retry
// from granting twice. Residual risk: a hard crash between the two inserts can
// leave one unaudited pack with the idempotency key stuck `in_flight` until it
// expires — acceptable for a manual, low-volume admin support action.

const GRANT_LIMIT = 30;
const RATE_WINDOW_MS = 60_000;
const SCOPE_PREFIX = "admin.paper-pack-grants";

const PAPERS_MAX = 50;
const DEFAULT_VALIDITY_DAYS = 365;
const VALIDITY_DAYS_MAX = 3650;
const REASON_MAX = 500;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function handleCreatePaperPackGrant(request: Request): Promise<Response> {
  const context = requestContext(request);
  const rateLimit = checkRateLimit("admin:paper-pack-grants", getClientIp(request), GRANT_LIMIT, RATE_WINDOW_MS);

  try {
    return await handleCreatePaperPackGrantRequest(request, context.requestId, rateLimit);
  } catch {
    return errorResponse("INTERNAL_ERROR", "An unexpected error occurred.", 500, context.requestId, rateLimit);
  }
}

async function handleCreatePaperPackGrantRequest(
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
      auth.reason === "forbidden" ? "Only the founder admin can grant papers." : "Authentication is required.",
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
    return errorResponse("VALIDATION_FAILED", "Paper-pack grant request is invalid.", 400, requestId, rateLimit);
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
    .select("id")
    .eq("id", parsed.student_id)
    .maybeSingle();
  if (student.error) throw student.error;
  if (!student.data) {
    const body = errorBody("STUDENT_NOT_FOUND", "Target student was not found.", requestId);
    await finishIdempotentRequest(service, scope, idempotencyKey, "failed", 404, body);
    return jsonResponse(body, 404, requestId, rateLimit);
  }

  const now = new Date();
  const expiresAt = new Date(now.getTime() + parsed.validity_days * 24 * 60 * 60 * 1000);
  const paperPackId = randomUUID();

  const insertedPack = await service.from("paper_packs").insert({
    id: paperPackId,
    student_id: parsed.student_id,
    purchase_order_id: null,
    papers_purchased: parsed.papers,
    papers_remaining: parsed.papers,
    purchased_at: now.toISOString(),
    expires_at: expiresAt.toISOString(),
    status: "active",
  });
  if (insertedPack.error) throw insertedPack.error;

  const audit = await service
    .from("admin_audit_logs")
    .insert({
      admin_user_id: auth.adminUserId,
      action_type: "paper_pack_grant",
      target_entity_type: "student",
      target_entity_id: parsed.student_id,
      notes: parsed.reason,
      metadata: {
        paper_pack_id: paperPackId,
        papers: parsed.papers,
        validity_days: parsed.validity_days,
        reason: parsed.reason,
      } as Json,
    })
    .select("id")
    .single();

  if (audit.error || !audit.data) {
    // Fail loudly: never keep an unaudited entitlement. paper_packs has no
    // append-only guard, so a best-effort delete cleans up before we surface 500.
    await service.from("paper_packs").delete().eq("id", paperPackId);
    throw audit.error ?? new Error("paper_pack_grant audit insert returned no row");
  }

  const activeRemaining = await service
    .from("paper_packs")
    .select("papers_remaining, expires_at")
    .eq("student_id", parsed.student_id)
    .eq("status", "active");
  if (activeRemaining.error) throw activeRemaining.error;

  const nowMs = now.getTime();
  const activePapersRemainingAfter = (activeRemaining.data ?? [])
    .filter((pack) => new Date(pack.expires_at).getTime() > nowMs)
    .reduce((sum, pack) => sum + pack.papers_remaining, 0);

  const responseBody = {
    paper_pack_id: paperPackId,
    papers_granted: parsed.papers,
    active_papers_remaining_after: activePapersRemainingAfter,
    audit_log_id: audit.data.id,
  };

  await finishIdempotentRequest(
    service,
    scope,
    idempotencyKey,
    "succeeded",
    201,
    responseBody as unknown as Json,
    "paper_packs",
    paperPackId,
  );
  return jsonResponse(responseBody, 201, requestId, rateLimit);
}

function parseGrantBody(
  body: unknown,
): { student_id: string; papers: number; reason: string; validity_days: number } | null {
  if (!body || typeof body !== "object") return null;
  const studentId = (body as { student_id?: unknown }).student_id;
  const papers = (body as { papers?: unknown }).papers;
  const reason = (body as { reason?: unknown }).reason;
  const validityDays = (body as { validity_days?: unknown }).validity_days;

  if (typeof studentId !== "string" || !UUID_RE.test(studentId.trim())) return null;
  if (typeof papers !== "number" || !Number.isInteger(papers) || papers <= 0 || papers > PAPERS_MAX) return null;
  if (typeof reason !== "string" || reason.trim().length === 0 || reason.trim().length > REASON_MAX) return null;

  let validity = DEFAULT_VALIDITY_DAYS;
  if (validityDays !== undefined && validityDays !== null) {
    if (typeof validityDays !== "number" || !Number.isInteger(validityDays) || validityDays <= 0 || validityDays > VALIDITY_DAYS_MAX) {
      return null;
    }
    validity = validityDays;
  }

  return { student_id: studentId.trim(), papers, reason: reason.trim(), validity_days: validity };
}
