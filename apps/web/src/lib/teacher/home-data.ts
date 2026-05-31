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

export type TeacherHomeData = {
  teacher: {
    id: string;
    full_name: string;
    email: string;
  };
  batches: TeacherHomeBatch[];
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

  return {
    teacher: {
      id: teacher.id,
      full_name: teacher.full_name,
      email: teacher.email,
    },
    batches: batchRows.map((batch) => ({
      ...batch,
      active_enrollment_count: enrollmentCounts.get(batch.id) ?? 0,
    })),
  };
}
