import type {
  TeacherBatchDetailResponse,
  TeacherBillingResponse,
  TeacherDeliveriesResponse,
  TeacherHomeResponse,
} from "@bujhchi/contracts";

import { errorResponse, getClientIp, jsonResponse, readJson, requestContext } from "../api/http";
import { createServiceSupabaseClient } from "../api/supabase";
import type { BearerSessionResult } from "../api/require-bearer-session";
import { requireBearerTeacherSession } from "../api/require-bearer-session";
import type { RateLimitResult } from "../api/rate-limit";
import { checkRateLimit } from "../api/rate-limit";
import { loadBatchDetail } from "./batch-detail";
import { loadTeacherBilling, listTeacherReceipts } from "./billing";
import { loadTeacherDeliveries } from "./deliveries";
import { loadDeliveryFullResults } from "./full-results";
import { loadTeacherHomeData } from "./home-data";

const READ_LIMIT = 240;
const RATE_WINDOW_MS = 60_000;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type RpcError = { code?: string; message?: string };
type RpcClient = {
  rpc: (
    fn: string,
    args: Record<string, unknown>,
  ) => Promise<{ error: RpcError | null; data?: unknown }>;
};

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

function authErrorResponse(
  auth: Extract<BearerSessionResult, { ok: false }>,
  requestId: string,
  rateLimit: RateLimitResult,
): Response {
  return errorResponse(
    auth.reason === "forbidden" ? "FORBIDDEN" : "UNAUTHORIZED",
    auth.reason === "forbidden"
      ? "Only teachers can view this workspace."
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

function readLimitFor(request: Request, key: string): { requestId: string; rateLimit: RateLimitResult } {
  const context = requestContext(request);
  return {
    requestId: context.requestId,
    rateLimit: checkRateLimit(key, getClientIp(request), READ_LIMIT, RATE_WINDOW_MS),
  };
}

function queryLimit(request: Request, fallback = 50): number {
  const raw = new URL(request.url).searchParams.get("limit");
  const parsed = raw ? Number.parseInt(raw, 10) : fallback;
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(100, Math.max(1, parsed));
}

function parseFutureDeadline(value: unknown): string | null {
  if (typeof value !== "string" || value.trim().length === 0) {
    return null;
  }
  const ms = Date.parse(value);
  if (!Number.isFinite(ms) || ms <= Date.now()) {
    return null;
  }
  return new Date(ms).toISOString();
}

function lifecycleRpcResponse(
  error: RpcError,
  requestId: string,
  rateLimit: RateLimitResult,
): Response {
  switch (error.code) {
    case "P0501":
      return errorResponse("DELIVERY_NOT_FOUND", "Delivery was not found.", 404, requestId, rateLimit);
    case "P0502":
      return errorResponse("DELIVERY_NOT_PUBLISHED", "Only open deliveries can be changed.", 409, requestId, rateLimit);
    case "P0503":
      return errorResponse("DELIVERY_DEADLINE_NOT_FUTURE", "Choose a future deadline.", 422, requestId, rateLimit);
    case "P0504":
      return errorResponse("DELIVERY_NOT_CANCELLED", "Only cancelled deliveries can be restored.", 409, requestId, rateLimit);
    case "P0505":
      return errorResponse("DELIVERY_RESTORE_DEADLINE_REQUIRED", "Choose a future deadline to restore this delivery.", 422, requestId, rateLimit);
    case "P0506":
      return errorResponse("ASSIGNMENT_NOT_FOUND", "Assignment was not found.", 404, requestId, rateLimit);
    case "42501":
      return errorResponse("FORBIDDEN", "You cannot change this resource.", 403, requestId, rateLimit);
    default:
      return errorResponse("INTERNAL_ERROR", "An unexpected error occurred.", 500, requestId, rateLimit);
  }
}

async function teacherOwnsDelivery(teacherId: string, deliveryId: string): Promise<boolean> {
  const service = createServiceSupabaseClient();
  const row = await service
    .from("assignment_deliveries")
    .select("id")
    .eq("id", deliveryId)
    .eq("teacher_id", teacherId)
    .maybeSingle();
  if (row.error) {
    throw row.error;
  }
  return Boolean(row.data?.id);
}

async function teacherOwnsActiveAssignment(teacherId: string, assignmentId: string): Promise<boolean> {
  const service = createServiceSupabaseClient();
  const row = await service
    .from("assignments")
    .select("id")
    .eq("id", assignmentId)
    .eq("teacher_id", teacherId)
    .neq("status", "archived")
    .maybeSingle();
  if (row.error) {
    throw row.error;
  }
  return Boolean(row.data?.id);
}

export async function handleTeacherHome(request: Request): Promise<Response> {
  const { requestId, rateLimit } = readLimitFor(request, "teacher:mobile-home");

  try {
    if (!rateLimit.allowed) {
      return rateLimitedResponse(requestId, rateLimit);
    }

    const auth = await requireTeacher(request, requestId, rateLimit);
    if (auth instanceof Response) {
      return auth;
    }

    const home = await loadTeacherHomeData(auth.supabase, auth.userId);
    if (home.status === "not_found") {
      return errorResponse("TEACHER_NOT_FOUND", "Teacher was not found.", 404, requestId, rateLimit);
    }
    if (home.status === "error") {
      return errorResponse("INTERNAL_ERROR", "An unexpected error occurred.", 500, requestId, rateLimit);
    }

    return jsonResponse(home.data satisfies TeacherHomeResponse, 200, requestId, rateLimit);
  } catch {
    return errorResponse("INTERNAL_ERROR", "An unexpected error occurred.", 500, requestId, rateLimit);
  }
}

export async function handleTeacherBatchDetail(
  request: Request,
  batchId: string,
): Promise<Response> {
  const { requestId, rateLimit } = readLimitFor(request, "teacher:mobile-batch");

  try {
    if (!rateLimit.allowed) {
      return rateLimitedResponse(requestId, rateLimit);
    }

    const auth = await requireTeacher(request, requestId, rateLimit);
    if (auth instanceof Response) {
      return auth;
    }

    if (!UUID_PATTERN.test(batchId)) {
      return errorResponse("BATCH_NOT_FOUND", "Batch was not found.", 404, requestId, rateLimit);
    }

    const batch = await loadBatchDetail(auth.teacherId, batchId);
    if (batch.status !== "ok") {
      return errorResponse("BATCH_NOT_FOUND", "Batch was not found.", 404, requestId, rateLimit);
    }

    return jsonResponse(batch.data satisfies TeacherBatchDetailResponse, 200, requestId, rateLimit);
  } catch {
    return errorResponse("INTERNAL_ERROR", "An unexpected error occurred.", 500, requestId, rateLimit);
  }
}

export async function handleTeacherResults(
  request: Request,
  deliveryId: string,
): Promise<Response> {
  const { requestId, rateLimit } = readLimitFor(request, "teacher:mobile-results");

  try {
    if (!rateLimit.allowed) {
      return rateLimitedResponse(requestId, rateLimit);
    }

    const auth = await requireTeacher(request, requestId, rateLimit);
    if (auth instanceof Response) {
      return auth;
    }

    if (!UUID_PATTERN.test(deliveryId)) {
      return errorResponse("DELIVERY_NOT_FOUND", "Delivery was not found.", 404, requestId, rateLimit);
    }

    const result = await loadDeliveryFullResults(deliveryId, auth.teacherId);
    if (result.status === "not_found") {
      return errorResponse("DELIVERY_NOT_FOUND", "Delivery was not found.", 404, requestId, rateLimit);
    }
    if (result.status === "forbidden") {
      return errorResponse("FORBIDDEN", "You cannot view this delivery.", 403, requestId, rateLimit);
    }

    return jsonResponse(result.data, 200, requestId, rateLimit);
  } catch {
    return errorResponse("INTERNAL_ERROR", "An unexpected error occurred.", 500, requestId, rateLimit);
  }
}

export async function handleTeacherDeliveries(request: Request): Promise<Response> {
  const { requestId, rateLimit } = readLimitFor(request, "teacher:mobile-deliveries");

  try {
    if (!rateLimit.allowed) {
      return rateLimitedResponse(requestId, rateLimit);
    }

    const auth = await requireTeacher(request, requestId, rateLimit);
    if (auth instanceof Response) {
      return auth;
    }

    const limit = queryLimit(request);
    const deliveries = await loadTeacherDeliveries(auth.teacherId, { limit });
    return jsonResponse({ deliveries, limit } satisfies TeacherDeliveriesResponse, 200, requestId, rateLimit);
  } catch {
    return errorResponse("INTERNAL_ERROR", "An unexpected error occurred.", 500, requestId, rateLimit);
  }
}

export async function handleTeacherBilling(request: Request): Promise<Response> {
  const { requestId, rateLimit } = readLimitFor(request, "teacher:mobile-billing");

  try {
    if (!rateLimit.allowed) {
      return rateLimitedResponse(requestId, rateLimit);
    }

    const auth = await requireTeacher(request, requestId, rateLimit);
    if (auth instanceof Response) {
      return auth;
    }

    const billing = await loadTeacherBilling(auth.teacherId);
    if (billing.status === "not_found") {
      return errorResponse("TEACHER_NOT_FOUND", "Teacher was not found.", 404, requestId, rateLimit);
    }

    const receipts = await listTeacherReceipts(auth.teacherId);
    const body: TeacherBillingResponse = {
      billing: billing.data,
      receipts,
    };
    return jsonResponse(body, 200, requestId, rateLimit);
  } catch {
    return errorResponse("INTERNAL_ERROR", "An unexpected error occurred.", 500, requestId, rateLimit);
  }
}

export async function handleCancelTeacherDelivery(
  request: Request,
  deliveryId: string,
): Promise<Response> {
  const { requestId, rateLimit } = readLimitFor(request, "teacher:mobile-cancel-delivery");

  try {
    if (!rateLimit.allowed) {
      return rateLimitedResponse(requestId, rateLimit);
    }
    const auth = await requireTeacher(request, requestId, rateLimit);
    if (auth instanceof Response) {
      return auth;
    }
    if (!UUID_PATTERN.test(deliveryId) || !(await teacherOwnsDelivery(auth.teacherId, deliveryId))) {
      return errorResponse("DELIVERY_NOT_FOUND", "Delivery was not found.", 404, requestId, rateLimit);
    }

    const rpc = await (auth.supabase as unknown as RpcClient).rpc(
      "teacher_cancel_assignment_delivery",
      { p_delivery_id: deliveryId },
    );
    if (rpc.error) {
      return lifecycleRpcResponse(rpc.error, requestId, rateLimit);
    }
    const row = Array.isArray(rpc.data) ? rpc.data[0] : null;
    return jsonResponse({ ok: true, ...row }, 200, requestId, rateLimit);
  } catch {
    return errorResponse("INTERNAL_ERROR", "An unexpected error occurred.", 500, requestId, rateLimit);
  }
}

export async function handleUpdateTeacherDeliveryDeadline(
  request: Request,
  deliveryId: string,
): Promise<Response> {
  const { requestId, rateLimit } = readLimitFor(request, "teacher:mobile-delivery-deadline");

  try {
    if (!rateLimit.allowed) {
      return rateLimitedResponse(requestId, rateLimit);
    }
    const auth = await requireTeacher(request, requestId, rateLimit);
    if (auth instanceof Response) {
      return auth;
    }
    if (!UUID_PATTERN.test(deliveryId) || !(await teacherOwnsDelivery(auth.teacherId, deliveryId))) {
      return errorResponse("DELIVERY_NOT_FOUND", "Delivery was not found.", 404, requestId, rateLimit);
    }

    const body = await readJson(request);
    const deadline = parseFutureDeadline(
      body && typeof body === "object" ? (body as { deadline?: unknown }).deadline : null,
    );
    if (!deadline) {
      return errorResponse("DELIVERY_DEADLINE_NOT_FUTURE", "Choose a future deadline.", 422, requestId, rateLimit);
    }

    const rpc = await (auth.supabase as unknown as RpcClient).rpc(
      "teacher_update_delivery_deadline",
      { p_delivery_id: deliveryId, p_deadline: deadline },
    );
    if (rpc.error) {
      return lifecycleRpcResponse(rpc.error, requestId, rateLimit);
    }
    const row = Array.isArray(rpc.data) ? rpc.data[0] : null;
    return jsonResponse({ ok: true, ...row }, 200, requestId, rateLimit);
  } catch {
    return errorResponse("INTERNAL_ERROR", "An unexpected error occurred.", 500, requestId, rateLimit);
  }
}

export async function handleRestoreTeacherDelivery(
  request: Request,
  deliveryId: string,
): Promise<Response> {
  const { requestId, rateLimit } = readLimitFor(request, "teacher:mobile-restore-delivery");

  try {
    if (!rateLimit.allowed) {
      return rateLimitedResponse(requestId, rateLimit);
    }
    const auth = await requireTeacher(request, requestId, rateLimit);
    if (auth instanceof Response) {
      return auth;
    }
    if (!UUID_PATTERN.test(deliveryId) || !(await teacherOwnsDelivery(auth.teacherId, deliveryId))) {
      return errorResponse("DELIVERY_NOT_FOUND", "Delivery was not found.", 404, requestId, rateLimit);
    }

    const body = await readJson(request);
    const rawDeadline =
      body && typeof body === "object" ? (body as { deadline?: unknown }).deadline : null;
    const deadline = rawDeadline == null || rawDeadline === "" ? null : parseFutureDeadline(rawDeadline);
    if (rawDeadline != null && rawDeadline !== "" && !deadline) {
      return errorResponse("DELIVERY_DEADLINE_NOT_FUTURE", "Choose a future deadline.", 422, requestId, rateLimit);
    }

    const rpc = await (auth.supabase as unknown as RpcClient).rpc(
      "teacher_restore_assignment_delivery",
      { p_delivery_id: deliveryId, p_deadline: deadline },
    );
    if (rpc.error) {
      return lifecycleRpcResponse(rpc.error, requestId, rateLimit);
    }
    const row = Array.isArray(rpc.data) ? rpc.data[0] : null;
    return jsonResponse({ ok: true, ...row }, 200, requestId, rateLimit);
  } catch {
    return errorResponse("INTERNAL_ERROR", "An unexpected error occurred.", 500, requestId, rateLimit);
  }
}

export async function handleDuplicateTeacherAssignment(
  request: Request,
  assignmentId: string,
): Promise<Response> {
  const { requestId, rateLimit } = readLimitFor(request, "teacher:mobile-duplicate-assignment");

  try {
    if (!rateLimit.allowed) {
      return rateLimitedResponse(requestId, rateLimit);
    }
    const auth = await requireTeacher(request, requestId, rateLimit);
    if (auth instanceof Response) {
      return auth;
    }
    if (!UUID_PATTERN.test(assignmentId) || !(await teacherOwnsActiveAssignment(auth.teacherId, assignmentId))) {
      return errorResponse("ASSIGNMENT_NOT_FOUND", "Assignment was not found.", 404, requestId, rateLimit);
    }

    const rpc = await (auth.supabase as unknown as RpcClient).rpc(
      "teacher_duplicate_assignment",
      { p_assignment_id: assignmentId },
    );
    if (rpc.error) {
      return lifecycleRpcResponse(rpc.error, requestId, rateLimit);
    }
    return jsonResponse({ ok: true, assignment_id: String(rpc.data) }, 200, requestId, rateLimit);
  } catch {
    return errorResponse("INTERNAL_ERROR", "An unexpected error occurred.", 500, requestId, rateLimit);
  }
}

export async function handleStartTeacherAssignmentExtraction(
  request: Request,
  assignmentId: string,
): Promise<Response> {
  const { requestId, rateLimit } = readLimitFor(request, "teacher:mobile-start-extraction");

  try {
    if (!rateLimit.allowed) {
      return rateLimitedResponse(requestId, rateLimit);
    }
    const auth = await requireTeacher(request, requestId, rateLimit);
    if (auth instanceof Response) {
      return auth;
    }
    if (!UUID_PATTERN.test(assignmentId)) {
      return errorResponse("ASSIGNMENT_NOT_FOUND", "Assignment was not found.", 404, requestId, rateLimit);
    }

    const service = createServiceSupabaseClient();
    const assignment = await service
      .from("assignments")
      .select("id, qp_storage_path, ms_storage_path")
      .eq("id", assignmentId)
      .eq("teacher_id", auth.teacherId)
      .neq("status", "archived")
      .maybeSingle();
    if (assignment.error) {
      return errorResponse("INTERNAL_ERROR", "Could not load this assignment.", 500, requestId, rateLimit);
    }
    if (!assignment.data?.id) {
      return errorResponse("ASSIGNMENT_NOT_FOUND", "Assignment was not found.", 404, requestId, rateLimit);
    }
    if (!assignment.data.qp_storage_path || !assignment.data.ms_storage_path) {
      return errorResponse(
        "MATERIALS_INCOMPLETE",
        "Upload both the question paper and the mark scheme before starting extraction.",
        409,
        requestId,
        rateLimit,
      );
    }

    const update = await service
      .from("assignments")
      .update({ extraction_status: "extracting", draft_extraction: null })
      .eq("id", assignmentId)
      .eq("teacher_id", auth.teacherId)
      .select("id");
    if (update.error) {
      return errorResponse("INTERNAL_ERROR", "Could not start question extraction.", 500, requestId, rateLimit);
    }
    if (!update.data || update.data.length === 0) {
      return errorResponse("ASSIGNMENT_NOT_FOUND", "Assignment was not found.", 404, requestId, rateLimit);
    }

    return jsonResponse({ ok: true, assignment_id: assignmentId, status: "extracting" }, 202, requestId, rateLimit);
  } catch {
    return errorResponse("INTERNAL_ERROR", "An unexpected error occurred.", 500, requestId, rateLimit);
  }
}

// Archive (soft-delete) mutations. These mirror the teacher web server actions:
// service-client write gated on the caller's own teacher_id (the tables are
// admin-only under RLS). `.select("id")` lets us 404 when nothing the teacher
// owns matched, without leaking whether the row exists for someone else.
export async function handleArchiveTeacherBatch(
  request: Request,
  batchId: string,
): Promise<Response> {
  const { requestId, rateLimit } = readLimitFor(request, "teacher:mobile-archive-batch");

  try {
    if (!rateLimit.allowed) {
      return rateLimitedResponse(requestId, rateLimit);
    }
    const auth = await requireTeacher(request, requestId, rateLimit);
    if (auth instanceof Response) {
      return auth;
    }
    if (!UUID_PATTERN.test(batchId)) {
      return errorResponse("BATCH_NOT_FOUND", "Batch was not found.", 404, requestId, rateLimit);
    }

    const service = createServiceSupabaseClient();
    const update = await service
      .from("batches")
      .update({ status: "archived" })
      .eq("id", batchId)
      .eq("teacher_id", auth.teacherId)
      .eq("status", "active")
      .select("id");
    if (update.error) {
      return errorResponse("INTERNAL_ERROR", "Could not archive the batch.", 500, requestId, rateLimit);
    }
    if (!update.data || update.data.length === 0) {
      return errorResponse("BATCH_NOT_FOUND", "Batch was not found.", 404, requestId, rateLimit);
    }
    return jsonResponse({ archived: true }, 200, requestId, rateLimit);
  } catch {
    return errorResponse("INTERNAL_ERROR", "An unexpected error occurred.", 500, requestId, rateLimit);
  }
}

export async function handleArchiveTeacherAssignment(
  request: Request,
  assignmentId: string,
): Promise<Response> {
  const { requestId, rateLimit } = readLimitFor(request, "teacher:mobile-archive-assignment");

  try {
    if (!rateLimit.allowed) {
      return rateLimitedResponse(requestId, rateLimit);
    }
    const auth = await requireTeacher(request, requestId, rateLimit);
    if (auth instanceof Response) {
      return auth;
    }
    if (!UUID_PATTERN.test(assignmentId)) {
      return errorResponse("ASSIGNMENT_NOT_FOUND", "Assignment was not found.", 404, requestId, rateLimit);
    }

    const service = createServiceSupabaseClient();
    const update = await service
      .from("assignments")
      .update({ status: "archived" })
      .eq("id", assignmentId)
      .eq("teacher_id", auth.teacherId)
      .neq("status", "archived")
      .select("id");
    if (update.error) {
      return errorResponse("INTERNAL_ERROR", "Could not archive the assignment.", 500, requestId, rateLimit);
    }
    if (!update.data || update.data.length === 0) {
      return errorResponse("ASSIGNMENT_NOT_FOUND", "Assignment was not found.", 404, requestId, rateLimit);
    }
    return jsonResponse({ archived: true }, 200, requestId, rateLimit);
  } catch {
    return errorResponse("INTERNAL_ERROR", "An unexpected error occurred.", 500, requestId, rateLimit);
  }
}

export async function handleArchiveTeacherDelivery(
  request: Request,
  deliveryId: string,
): Promise<Response> {
  const { requestId, rateLimit } = readLimitFor(request, "teacher:mobile-archive-delivery");

  try {
    if (!rateLimit.allowed) {
      return rateLimitedResponse(requestId, rateLimit);
    }
    const auth = await requireTeacher(request, requestId, rateLimit);
    if (auth instanceof Response) {
      return auth;
    }
    if (!UUID_PATTERN.test(deliveryId)) {
      return errorResponse("DELIVERY_NOT_FOUND", "Assignment was not found.", 404, requestId, rateLimit);
    }

    const service = createServiceSupabaseClient();
    const update = await service
      .from("assignment_deliveries")
      .update({ archived_at: new Date().toISOString() })
      .eq("id", deliveryId)
      .eq("teacher_id", auth.teacherId)
      .is("archived_at", null)
      .select("id");
    if (update.error) {
      return errorResponse("INTERNAL_ERROR", "Could not remove the delivery.", 500, requestId, rateLimit);
    }
    if (!update.data || update.data.length === 0) {
      return errorResponse("DELIVERY_NOT_FOUND", "Assignment was not found.", 404, requestId, rateLimit);
    }
    return jsonResponse({ archived: true }, 200, requestId, rateLimit);
  } catch {
    return errorResponse("INTERNAL_ERROR", "An unexpected error occurred.", 500, requestId, rateLimit);
  }
}
