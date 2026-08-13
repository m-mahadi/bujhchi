import { createServiceSupabaseClient } from "../api/supabase";

export type TeacherDeliveryListItem = {
  id: string;
  assignment_title: string;
  batch_name: string;
  status: string;
  deadline: string | null;
  created_at: string;
  diagnosis_summary: string | null;
};

type LoadTeacherDeliveriesOptions = {
  limit?: number;
  includeArchived?: boolean;
};

function clampLimit(limit: number | undefined): number {
  if (!Number.isFinite(limit)) return 50;
  return Math.min(100, Math.max(1, Math.trunc(limit ?? 50)));
}

function pickName(value: unknown, key: "title" | "name"): string {
  const object = value as Record<string, string> | Record<string, string>[] | null;
  if (Array.isArray(object)) return object[0]?.[key] ?? "";
  return object?.[key] ?? "";
}

function summaryOf(snapshot: unknown): string | null {
  if (snapshot && typeof snapshot === "object" && "summary_sentence" in snapshot) {
    const summary = (snapshot as { summary_sentence?: unknown }).summary_sentence;
    return typeof summary === "string" && summary.trim() ? summary : null;
  }
  return null;
}

export async function loadTeacherDeliveries(
  teacherId: string,
  options: LoadTeacherDeliveriesOptions = {},
): Promise<TeacherDeliveryListItem[]> {
  const service = createServiceSupabaseClient();
  let query = service
    .from("assignment_deliveries")
    .select(
      "id, status, deadline, created_at, class_diagnosis_snapshot, assignment:assignments(title), batch:batches(name)",
    )
    .eq("teacher_id", teacherId)
    .order("created_at", { ascending: false })
    .limit(clampLimit(options.limit));

  if (!options.includeArchived) {
    query = query.is("archived_at", null);
  }

  const result = await query;
  if (result.error) {
    throw result.error;
  }

  return (result.data ?? []).map((delivery) => ({
    id: delivery.id,
    assignment_title: pickName(delivery.assignment, "title") || "Assignment",
    batch_name: pickName(delivery.batch, "name") || "Batch",
    status: delivery.status,
    deadline: delivery.deadline,
    created_at: delivery.created_at,
    diagnosis_summary: summaryOf(delivery.class_diagnosis_snapshot),
  }));
}
