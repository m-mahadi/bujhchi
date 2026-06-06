import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@bujhchi/db";

type Client = SupabaseClient<Database>;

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

export type TeacherHomeDelivery = {
  id: string;
  assignment_title: string;
  batch_name: string;
  status: string;
  deadline: string | null;
  diagnosis_summary: string | null;
};

export type TeacherHomePlan = {
  days_left: number;
  included_credits: number;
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

export async function loadTeacherHomeData(
  client: Client,
  authUserId: string,
): Promise<TeacherHomeData | null> {
  const { data: teacher, error: teacherError } = await client
    .from("teachers")
    .select("id, full_name, email")
    .eq("auth_user_id", authUserId)
    .maybeSingle();

  if (teacherError || !teacher) {
    return null;
  }

  const { data: batches, error: batchError } = await client
    .from("batches")
    .select("id, name, subject, status, join_code, created_at")
    .order("created_at", { ascending: false });

  if (batchError) {
    return null;
  }

  const batchRows = batches ?? [];
  const batchIds = batchRows.map((batch) => batch.id);
  const enrollmentCounts = new Map<string, number>();

  if (batchIds.length > 0) {
    const { data: enrollments, error: enrollmentError } = await client
      .from("enrollments")
      .select("batch_id, status")
      .in("batch_id", batchIds);

    if (enrollmentError) {
      return null;
    }

    for (const enrollment of enrollments ?? []) {
      if (enrollment.status !== "active") {
        continue;
      }

      enrollmentCounts.set(
        enrollment.batch_id,
        (enrollmentCounts.get(enrollment.batch_id) ?? 0) + 1,
      );
    }
  }

  const [assignmentsResult, deliveriesResult, planResult] = await Promise.all([
    client
      .from("assignments")
      .select("id, title, subject, status")
      .order("created_at", { ascending: false })
      .limit(12),
    client
      .from("assignment_deliveries")
      .select(
        "id, status, deadline, created_at, class_diagnosis_snapshot, assignment:assignments(title), batch:batches(name)",
      )
      .order("created_at", { ascending: false })
      .limit(8),
    client
      .from("teacher_plan_periods")
      .select("expires_at, included_credits_granted")
      .eq("status", "active")
      .order("expires_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  const assignments: TeacherHomeAssignment[] = (assignmentsResult.error ? [] : assignmentsResult.data ?? []).map(
    (a) => ({ id: a.id, title: a.title, subject: a.subject ?? "", status: a.status }),
  );

  const pickName = (v: unknown, key: "title" | "name"): string => {
    const o = v as Record<string, string> | Record<string, string>[] | null;
    if (Array.isArray(o)) return o[0]?.[key] ?? "";
    return o?.[key] ?? "";
  };

  const summaryOf = (snap: unknown): string | null => {
    if (snap && typeof snap === "object" && "summary_sentence" in snap) {
      const s = (snap as { summary_sentence?: unknown }).summary_sentence;
      return typeof s === "string" && s.trim() ? s : null;
    }
    return null;
  };

  const deliveries: TeacherHomeDelivery[] = (deliveriesResult.error ? [] : deliveriesResult.data ?? []).map((d) => ({
    id: d.id,
    assignment_title: pickName(d.assignment, "title") || "Assignment",
    batch_name: pickName(d.batch, "name") || "Batch",
    status: d.status,
    deadline: d.deadline,
    diagnosis_summary: summaryOf(d.class_diagnosis_snapshot),
  }));

  let plan: TeacherHomePlan | null = null;
  if (!planResult.error && planResult.data?.expires_at) {
    const ms = Date.parse(planResult.data.expires_at);
    const daysLeft = Number.isFinite(ms) ? Math.max(0, Math.ceil((ms - Date.now()) / 86_400_000)) : 0;
    plan = { days_left: daysLeft, included_credits: planResult.data.included_credits_granted ?? 0 };
  }

  return {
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
}
