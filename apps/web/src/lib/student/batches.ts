import type { StudentBatchSummary } from "@bujhchi/contracts";

import { createServiceSupabaseClient } from "../api/supabase";

// The student's own roster view. A student may always read their own enrollment
// rows (RLS allows it), but we go through the service client here for symmetry
// with the rest of the student read path and to join batch + teacher names in a
// single trusted query. Only the student's own rows are ever returned — every
// query is scoped by `student_id`.

type EnrollmentRow = {
  id: string;
  batch_id: string;
  status: string;
  joined_at: string | null;
  created_at: string;
};

const VISIBLE_STATUSES = new Set(["requested", "active"]);

function toStatus(value: string): StudentBatchSummary["status"] {
  switch (value) {
    case "requested":
    case "active":
    case "left":
    case "removed":
    case "rejected":
      return value;
    default:
      return "requested";
  }
}

/**
 * Lists the batches the student has joined or requested to join, newest request
 * first. Only `requested` and `active` enrollments are returned — rejected,
 * left, and removed rows are hidden so the roster shows what the student can
 * actually act on. Each row is joined to its batch (name + subject) and the
 * owning teacher's display name.
 */
export async function listStudentBatches(
  studentId: string,
): Promise<StudentBatchSummary[]> {
  const service = createServiceSupabaseClient();

  const enrollments = await service
    .from("enrollments")
    .select("id, batch_id, status, joined_at, created_at")
    .eq("student_id", studentId);
  if (enrollments.error) {
    throw enrollments.error;
  }
  const rows = ((enrollments.data ?? []) as EnrollmentRow[]).filter((row) =>
    VISIBLE_STATUSES.has(row.status),
  );
  if (rows.length === 0) {
    return [];
  }

  const batchIds = [...new Set(rows.map((row) => row.batch_id))];
  const batches = await service
    .from("batches")
    .select("id, name, subject, teacher_id")
    .in("id", batchIds);
  if (batches.error) {
    throw batches.error;
  }
  type BatchRow = { id: string; name: string; subject: string; teacher_id: string };
  const batchById = new Map<string, BatchRow>();
  for (const batch of (batches.data ?? []) as BatchRow[]) {
    batchById.set(batch.id, batch);
  }

  const teacherIds = [
    ...new Set([...batchById.values()].map((batch) => batch.teacher_id)),
  ];
  const teachers = await service
    .from("teachers")
    .select("id, full_name")
    .in("id", teacherIds);
  if (teachers.error) {
    throw teachers.error;
  }
  const teacherNameById = new Map<string, string>();
  for (const teacher of (teachers.data ?? []) as { id: string; full_name: string }[]) {
    teacherNameById.set(teacher.id, teacher.full_name);
  }

  const items: StudentBatchSummary[] = [];
  for (const row of rows) {
    const batch = batchById.get(row.batch_id);
    if (!batch) {
      continue;
    }
    items.push({
      enrollment_id: row.id,
      batch_id: batch.id,
      batch_name: batch.name,
      subject: batch.subject,
      teacher_name: teacherNameById.get(batch.teacher_id) ?? "",
      status: toStatus(row.status),
      joined_at: row.joined_at,
    });
  }

  // Newest request first.
  const createdAtById = new Map(rows.map((row) => [row.id, row.created_at]));
  items.sort(
    (a, b) =>
      Date.parse(createdAtById.get(b.enrollment_id) ?? "") -
      Date.parse(createdAtById.get(a.enrollment_id) ?? ""),
  );
  return items;
}
