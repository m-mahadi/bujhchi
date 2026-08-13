import type { SupabaseClient } from "@supabase/supabase-js";

import { createServiceSupabaseClient } from "../api/supabase";

export type OwnedAssignmentRow = {
  id: string;
  teacher_id: string;
  title: string;
  status: string;
  extraction_status: string;
  qp_storage_path: string | null;
  ms_storage_path: string | null;
  draft_extraction: unknown;
};

export async function loadAssignmentForTeacher(
  teacherId: string,
  assignmentId: string,
): Promise<OwnedAssignmentRow | null> {
  const service = createServiceSupabaseClient();
  const { data, error } = await service
    .from("assignments")
    .select(
      "id, teacher_id, title, status, extraction_status, qp_storage_path, ms_storage_path, draft_extraction",
    )
    .eq("id", assignmentId)
    .eq("teacher_id", teacherId)
    .maybeSingle();

  if (error || !data) {
    return null;
  }

  return data as OwnedAssignmentRow;
}

export async function teacherHasActivePlan(teacherId: string): Promise<boolean> {
  const service = createServiceSupabaseClient();
  const now = new Date().toISOString();
  const { data, error } = await service
    .from("teacher_plan_periods")
    .select("id")
    .eq("teacher_id", teacherId)
    .eq("status", "active")
    .lte("started_at", now)
    .gt("expires_at", now)
    .limit(1)
    .maybeSingle();

  if (error) {
    throw error;
  }

  return Boolean(data?.id);
}

export async function teacherOwnsAssignment(
  client: SupabaseClient,
  teacherId: string,
  assignmentId: string,
): Promise<boolean> {
  const row = await loadAssignmentForTeacher(teacherId, assignmentId);
  return row !== null;
}
