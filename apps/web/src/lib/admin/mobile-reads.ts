import { errorResponse, getClientIp, jsonResponse, requestContext } from "../api/http";
import type { RateLimitResult } from "../api/rate-limit";
import { checkRateLimit } from "../api/rate-limit";
import type { BearerAdminSessionResult } from "../api/require-bearer-session";
import { requireBearerAdminSession } from "../api/require-bearer-session";
import {
  loadDeadLetterJobs,
  loadFulfillmentsNeedingAttention,
  loadStudentSupportView,
  loadTeacherSupportView,
} from "./support-views";

const READ_LIMIT = 240;
const RATE_WINDOW_MS = 60_000;

function readLimitFor(request: Request, key: string): { requestId: string; rateLimit: RateLimitResult } {
  const context = requestContext(request);
  return {
    requestId: context.requestId,
    rateLimit: checkRateLimit(key, getClientIp(request), READ_LIMIT, RATE_WINDOW_MS),
  };
}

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
  auth: Extract<BearerAdminSessionResult, { ok: false }>,
  requestId: string,
  rateLimit: RateLimitResult,
): Response {
  return errorResponse(
    auth.reason === "forbidden" ? "FORBIDDEN" : "UNAUTHORIZED",
    auth.reason === "forbidden"
      ? "Only active admins can view admin support data."
      : "Authentication is required.",
    auth.reason === "forbidden" ? 403 : 401,
    requestId,
    rateLimit,
  );
}

async function requireAdmin(
  request: Request,
  requestId: string,
  rateLimit: RateLimitResult,
): Promise<Extract<BearerAdminSessionResult, { ok: true }> | Response> {
  const auth = await requireBearerAdminSession(request);
  if (!auth.ok) return authErrorResponse(auth, requestId, rateLimit);
  return auth;
}

export async function handleAdminOverview(request: Request): Promise<Response> {
  const { requestId, rateLimit } = readLimitFor(request, "admin:mobile-overview");

  try {
    if (!rateLimit.allowed) return rateLimitedResponse(requestId, rateLimit);
    const auth = await requireAdmin(request, requestId, rateLimit);
    if (auth instanceof Response) return auth;

    const [fulfillments, deadLetters] = await Promise.all([
      loadFulfillmentsNeedingAttention(),
      loadDeadLetterJobs(200),
    ]);

    return jsonResponse(
      {
        fulfillments_needing_attention: [
          ...fulfillments.failed_fulfillments.map((row) => ({
            kind: "failed_fulfillment",
            id: row.id,
            purchase_order_id: row.purchase_order_id,
            status: row.status,
            fulfillment_type: row.fulfillment_type,
            created_at: row.created_at,
          })),
          ...fulfillments.paid_orders_without_fulfillment.map((row) => ({
            kind: "paid_order_without_fulfillment",
            id: row.id,
            purchase_order_id: row.id,
            teacher_id: row.teacher_id,
            teacher_full_name: row.teacher_full_name,
            teacher_email: row.teacher_email,
            purchase_type: row.purchase_type,
            amount_paisa: row.amount_paisa,
            paid_at: row.paid_at,
          })),
        ],
        dead_letter_count: deadLetters.length,
      },
      200,
      requestId,
      rateLimit,
    );
  } catch {
    return errorResponse("INTERNAL_ERROR", "An unexpected error occurred.", 500, requestId, rateLimit);
  }
}

export async function handleAdminTeacherLookup(request: Request): Promise<Response> {
  const { requestId, rateLimit } = readLimitFor(request, "admin:mobile-teachers");

  try {
    if (!rateLimit.allowed) return rateLimitedResponse(requestId, rateLimit);
    const auth = await requireAdmin(request, requestId, rateLimit);
    if (auth instanceof Response) return auth;

    const query = new URL(request.url).searchParams.get("query")?.trim() ?? "";
    if (!query) return jsonResponse({ teachers: [] }, 200, requestId, rateLimit);

    const result = await loadTeacherSupportView(query);
    if (result.status === "not_found") return jsonResponse({ teachers: [] }, 200, requestId, rateLimit);

    const nowMs = Date.now();
    const activePlan = result.data.plan_periods.find(
      (plan) =>
        plan.status === "active" &&
        !plan.revoked_at &&
        new Date(plan.started_at).getTime() <= nowMs &&
        new Date(plan.expires_at).getTime() > nowMs,
    );
    return jsonResponse(
      {
        teachers: [
          {
            id: result.data.teacher.id,
            full_name: result.data.teacher.full_name,
            email: result.data.teacher.email,
            plan_status: activePlan ? "active" : "inactive",
            plan_expires_at: activePlan?.expires_at ?? null,
            spendable_balance: result.data.spendable_balance,
            admin_credit_balance: result.data.admin_credit_balance,
          },
        ],
      },
      200,
      requestId,
      rateLimit,
    );
  } catch {
    return errorResponse("INTERNAL_ERROR", "An unexpected error occurred.", 500, requestId, rateLimit);
  }
}

export async function handleAdminStudentLookup(request: Request): Promise<Response> {
  const { requestId, rateLimit } = readLimitFor(request, "admin:mobile-students");

  try {
    if (!rateLimit.allowed) return rateLimitedResponse(requestId, rateLimit);
    const auth = await requireAdmin(request, requestId, rateLimit);
    if (auth instanceof Response) return auth;

    const query = new URL(request.url).searchParams.get("query")?.trim() ?? "";
    if (!query) return jsonResponse({ students: [] }, 200, requestId, rateLimit);

    const result = await loadStudentSupportView(query);
    if (result.status === "not_found") return jsonResponse({ students: [] }, 200, requestId, rateLimit);

    const nowMs = Date.now();
    const activePacks = result.data.paper_packs.filter(
      (pack) => pack.status === "active" && new Date(pack.expires_at).getTime() > nowMs,
    );

    return jsonResponse(
      {
        students: [
          {
            id: result.data.student.id,
            full_name: result.data.student.full_name,
            email: result.data.student.email,
            has_used_trial: result.data.student.has_used_trial,
            active_papers_remaining: result.data.active_papers_remaining,
            active_paper_packs: activePacks.map((pack) => ({
              id: pack.id,
              papers_purchased: pack.papers_purchased,
              papers_remaining: pack.papers_remaining,
              purchased_at: pack.purchased_at,
              expires_at: pack.expires_at,
            })),
          },
        ],
      },
      200,
      requestId,
      rateLimit,
    );
  } catch {
    return errorResponse("INTERNAL_ERROR", "An unexpected error occurred.", 500, requestId, rateLimit);
  }
}
