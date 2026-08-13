import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@bujhchi/db";

import { createServiceSupabaseClient } from "../api/supabase";
import { loadTeacherDeliveries, type TeacherDeliveryListItem } from "./deliveries";

type Client = SupabaseClient<Database>;
type QueryResult<T> = { data: T[] | null; error: unknown };
type MaybeQueryResult<T> = { data: T | null; error: unknown };

export type TeacherHomeBatch = {
  id: string;
  name: string;
  subject: string;
  status: string;
  join_code: string;
  created_at: string;
  active_enrollment_count: number;
};

export type TeacherHomeAssignment = {
  id: string;
  title: string;
  subject: string;
  status: string;
};

export type TeacherHomeDelivery = TeacherDeliveryListItem;

export type TeacherHomePlan = {
  days_left: number;
  included_credits: number;
  /** Active, non-expired credit-lot balance (what grading can actually spend). */
  spendable_balance: number;
};

export type TeacherHomeData = {
  teacher: {
    id: string;
    full_name: string;
    email: string;
  };
  plan: TeacherHomePlan | null;
  batches: TeacherHomeBatch[];
  assignments: TeacherHomeAssignment[];
  deliveries: TeacherHomeDelivery[];
};

export type TeacherHomeLoadResult =
  | ({ status: "ok"; data: TeacherHomeData } & TeacherHomeData)
  | ({ status: "not_found"; data: null } & TeacherHomeData)
  | ({ status: "error"; message: string; data: null } & TeacherHomeData);

const EMPTY_HOME_DATA: TeacherHomeData = {
  teacher: {
    id: "",
    full_name: "",
    email: "",
  },
  plan: null,
  batches: [],
  assignments: [],
  deliveries: [],
};

function homeLoadError(
  status: "error",
  message: string,
): Extract<TeacherHomeLoadResult, { status: "error" }>;
function homeLoadError(
  status: "not_found",
): Extract<TeacherHomeLoadResult, { status: "not_found" }>;
function homeLoadError(
  status: "error" | "not_found",
  message?: string,
): Extract<TeacherHomeLoadResult, { status: "error" | "not_found" }> {
  if (status === "error") {
    return { status, message: message ?? "Could not load your workspace. Please retry.", data: null, ...EMPTY_HOME_DATA };
  }
  return { status, data: null, ...EMPTY_HOME_DATA };
}

export async function loadTeacherHomeData(
  client: Client,
  authUserId: string,
): Promise<TeacherHomeLoadResult> {
  // Teacher identity (by auth uid) and the teacher's active batches (RLS-scoped,
  // independent of teacher.id) are independent reads — fetch them together.
  const [teacherResult, batchResult] = await Promise.all([
    client.from("teachers").select("id, full_name, email").eq("auth_user_id", authUserId).maybeSingle(),
    client
      .from("batches")
      .select("id, name, subject, status, join_code, created_at")
      .eq("status", "active")
      .order("created_at", { ascending: false }),
  ]);

  const teacher = teacherResult.data;
  if (teacherResult.error) {
    return homeLoadError("error", "Could not load your teacher profile. Please retry.");
  }
  if (!teacher) {
    return homeLoadError("not_found");
  }
  if (batchResult.error) {
    return homeLoadError("error", "Could not load your batches. Please retry.");
  }

  const batchRows = batchResult.data ?? [];
  const batchIds = batchRows.map((batch) => batch.id);

  // Enrollment counts (need batchIds) and the teacher-scoped assignment /
  // delivery / plan / credit reads (need teacher.id) are independent of each
  // other — one parallel round instead of a serial chain.
  // assignments + assignment_deliveries have ADMIN-ONLY RLS — reading them via
  // the session client always returned empty lists. Service client + explicit
  // teacher scoping, like every other teacher read path.
  const service = createServiceSupabaseClient();
  const nowIso = new Date().toISOString();
  let enrollmentResult: QueryResult<{ batch_id: string; status: string }>;
  let assignmentsResult: QueryResult<{
    id: string;
    title: string;
    subject: string | null;
    status: string;
  }>;
  let deliveries: TeacherDeliveryListItem[];
  let planResult: MaybeQueryResult<{
    expires_at: string | null;
    included_credits_granted: number | null;
  }>;
  let lotsResult: QueryResult<{ remaining_amount: number | null }>;

  try {
    [enrollmentResult, assignmentsResult, deliveries, planResult, lotsResult] = await Promise.all([
      batchIds.length > 0
        ? client.from("enrollments").select("batch_id, status").in("batch_id", batchIds)
        : Promise.resolve({ data: [] as { batch_id: string; status: string }[], error: null }),
      service
        .from("assignments")
        .select("id, title, subject, status")
        .eq("teacher_id", teacher.id)
        .neq("status", "archived")
        .order("created_at", { ascending: false })
        .limit(12),
      loadTeacherDeliveries(teacher.id, { limit: 8 }),
      client
        .from("teacher_plan_periods")
        .select("expires_at, included_credits_granted")
        .eq("status", "active")
        .order("expires_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      client
        .from("credit_lots")
        .select("remaining_amount")
        .eq("status", "active")
        .gt("expires_at", nowIso),
    ]);
  } catch {
    return homeLoadError("error", "Could not load your workspace. Please retry.");
  }

  if (enrollmentResult.error) {
    return homeLoadError("error", "Could not load batch enrollment counts. Please retry.");
  }
  if (assignmentsResult.error) {
    return homeLoadError("error", "Could not load assignments. Please retry.");
  }
  if (planResult.error || lotsResult.error) {
    return homeLoadError("error", "Could not load billing status. Please retry.");
  }
  const enrollmentCounts = new Map<string, number>();
  for (const enrollment of enrollmentResult.data ?? []) {
    if (enrollment.status !== "active") {
      continue;
    }
    enrollmentCounts.set(
      enrollment.batch_id,
      (enrollmentCounts.get(enrollment.batch_id) ?? 0) + 1,
    );
  }

  const assignments: TeacherHomeAssignment[] = (assignmentsResult.data ?? []).map(
    (a) => ({ id: a.id, title: a.title, subject: a.subject ?? "", status: a.status }),
  );

  const spendableBalance = (lotsResult.data ?? []).reduce(
    (sum, lot) => sum + (lot.remaining_amount ?? 0),
    0,
  );

  let plan: TeacherHomePlan | null = null;
  if (planResult.data?.expires_at) {
    const ms = Date.parse(planResult.data.expires_at);
    const daysLeft = Number.isFinite(ms) ? Math.max(0, Math.ceil((ms - Date.now()) / 86_400_000)) : 0;
    plan = {
      days_left: daysLeft,
      included_credits: planResult.data.included_credits_granted ?? 0,
      spendable_balance: spendableBalance,
    };
  }

  const data: TeacherHomeData = {
    teacher: {
      id: teacher.id,
      full_name: teacher.full_name,
      email: teacher.email,
    },
    plan,
    batches: batchRows.map((batch) => ({
      ...batch,
      active_enrollment_count: enrollmentCounts.get(batch.id) ?? 0,
    })),
    assignments,
    deliveries,
  };

  return {
    status: "ok",
    data,
    ...data,
  };
}
