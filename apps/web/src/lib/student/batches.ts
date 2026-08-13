import type { StudentBatchSummary } from "@bujhchi/contracts";

import { createServiceSupabaseClient } from "../api/supabase";

// The student's own roster view. A student may always read their own enrollment
// rows (RLS allows it), but we go through the service client here for symmetry
// with the rest of the student read path and to join batch + teacher names in a
// single trusted query. Only the student's own rows are ever returned — every
// query is scoped by `student_id`.

type TeacherEmbed = { id: string; full_name: string };
type BatchEmbed = {
  id: string;
  name: string;
  subject: string;
  teacher_id: string;
  teacher: TeacherEmbed | TeacherEmbed[] | null;
};
type EnrollmentRow = {
  id: string;
  batch_id: string;
  status: string;
  joined_at: string | null;
  created_at: string;
  batch: BatchEmbed | BatchEmbed[] | null;
};

const VISIBLE_STATUSES = new Set(["requested", "active"]);

// PostgREST embeds a to-one relationship as an object, but the generated types
// sometimes widen it to an array — normalise either shape to a single row.
function firstEmbed<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) {
    return value[0] ?? null;
  }
  return value ?? null;
}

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

  // One trusted query: the student's enrollments with their batch (name +
  // subject + owning teacher) embedded, instead of three sequential round-trips
  // (enrollments -> batches -> teachers). Scoped to the student's own rows.
  const enrollments = await service
    .from("enrollments")
    .select(
      "id, batch_id, status, joined_at, created_at, batch:batches(id, name, subject, teacher_id, teacher:teachers(id, full_name))",
    )
    .eq("student_id", studentId);
  if (enrollments.error) {
    throw enrollments.error;
  }
  const rows = ((enrollments.data ?? []) as unknown as EnrollmentRow[]).filter((row) =>
    VISIBLE_STATUSES.has(row.status),
  );
  if (rows.length === 0) {
    return [];
  }

  const items: StudentBatchSummary[] = [];
  for (const row of rows) {
    const batch = firstEmbed(row.batch);
    if (!batch) {
      continue;
    }
    const teacher = firstEmbed(batch.teacher);
    items.push({
      enrollment_id: row.id,
      batch_id: batch.id,
      batch_name: batch.name,
      subject: batch.subject,
      teacher_id: batch.teacher_id,
      teacher_name: teacher?.full_name ?? "",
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
