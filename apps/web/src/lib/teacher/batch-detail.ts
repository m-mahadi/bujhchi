import { createServiceSupabaseClient } from "../api/supabase";

export type BatchPendingEnrollment = {
  enrollment_id: string;
  student_name: string;
  requested_at: string | null;
};

export type BatchRosterStudent = {
  enrollment_id: string;
  student_id: string | null;
  student_name: string;
  joined_at: string | null;
};

export type BatchDelivery = {
  delivery_id: string;
  assignment_title: string;
  status: string;
  deadline: string | null;
  created_at: string;
};

export type BatchDetail = {
  id: string;
  name: string;
  subject: string;
  description: string | null;
  status: string;
  join_code: string;
  pending: BatchPendingEnrollment[];
  roster: BatchRosterStudent[];
  deliveries: BatchDelivery[];
};

export type BatchDetailLoadError = "enrollments" | "deliveries";

export type BatchDetailResult =
  | { status: "ok"; data: BatchDetail; partial_errors: BatchDetailLoadError[] }
  | { status: "not_found" };

/**
 * Loads a single batch the teacher owns, with its pending join requests, active
 * roster, and deliveries. Uses the service client + an explicit ownership check
 * (the service-client + teacher_id pattern from Blocks 29–31) so we can read
 * student names that RLS does not expose to a teacher's own client.
 */
export async function loadBatchDetail(
  teacherId: string,
  batchId: string,
): Promise<BatchDetailResult> {
  const service = createServiceSupabaseClient();

  const batch = await service
    .from("batches")
    .select("id, name, subject, description, status, join_code, teacher_id")
    .eq("id", batchId)
    .maybeSingle();

  if (batch.error || !batch.data || batch.data.teacher_id !== teacherId) {
    return { status: "not_found" };
  }

  const [enrollments, deliveries] = await Promise.all([
    service
      .from("enrollments")
      .select("id, status, requested_at, joined_at, student:students(id, full_name)")
      .eq("batch_id", batchId)
      .in("status", ["requested", "active"])
      .order("created_at", { ascending: true }),
    service
      .from("assignment_deliveries")
      .select("id, status, deadline, created_at, assignment:assignments(title)")
      .eq("batch_id", batchId)
      .order("created_at", { ascending: false }),
  ]);

  const partialErrors: BatchDetailLoadError[] = [];
  if (enrollments.error) {
    partialErrors.push("enrollments");
  }
  if (deliveries.error) {
    partialErrors.push("deliveries");
  }

  const enrollmentRows = enrollments.error ? [] : (enrollments.data ?? []);
  const deliveryRows = deliveries.error ? [] : (deliveries.data ?? []);

  const studentName = (row: { student: unknown }): string => {
    const s = row.student as { full_name?: string } | { full_name?: string }[] | null;
    if (Array.isArray(s)) return s[0]?.full_name ?? "Student";
    return s?.full_name ?? "Student";
  };

  const studentId = (row: { student: unknown }): string | null => {
    const s = row.student as { id?: string } | { id?: string }[] | null;
    if (Array.isArray(s)) return s[0]?.id ?? null;
    return s?.id ?? null;
  };

  const pending: BatchPendingEnrollment[] = enrollmentRows
    .filter((e) => e.status === "requested")
    .map((e) => ({
      enrollment_id: e.id,
      student_name: studentName(e),
      requested_at: e.requested_at,
    }));

  const roster: BatchRosterStudent[] = enrollmentRows
    .filter((e) => e.status === "active")
    .map((e) => ({
      enrollment_id: e.id,
      student_id: studentId(e),
      student_name: studentName(e),
      joined_at: e.joined_at,
    }));

  const deliveryList: BatchDelivery[] = deliveryRows.map((d) => {
    const a = d.assignment as { title?: string } | { title?: string }[] | null;
    const title = Array.isArray(a) ? (a[0]?.title ?? "Assignment") : (a?.title ?? "Assignment");
    return {
      delivery_id: d.id,
      assignment_title: title,
      status: d.status,
      deadline: d.deadline,
      created_at: d.created_at,
    };
  });

  return {
    status: "ok",
    partial_errors: partialErrors,
    data: {
      id: batch.data.id,
      name: batch.data.name,
      subject: batch.data.subject,
      description: batch.data.description,
      status: batch.data.status,
      join_code: batch.data.join_code,
      pending,
      roster,
      deliveries: deliveryList,
    },
  };
}
