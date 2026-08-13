import type { ClassDiagnosis } from "@bujhchi/types";

import { createServiceSupabaseClient } from "../api/supabase";
import { teacherHasActivePlan } from "../assignments/assignment-ownership";

// Block 30 — Class Diagnosis (teacher web read).
//
// Reads ONLY the stored `assignment_deliveries.class_diagnosis_snapshot` — the
// screen never recomputes the diagnosis on view (the notification worker writes
// it once, after the grading run completes). Uses the service client with an
// explicit ownership check, mirroring the Block 29 Full Results loader.

export type ClassDiagnosisData = {
  delivery_id: string;
  batch_id: string;
  assignment_title: string;
  batch_name: string;
  generated_at: string | null;
  diagnosis: ClassDiagnosis | null;
};

export type ClassDiagnosisResult =
  | { status: "ok"; data: ClassDiagnosisData }
  | { status: "not_found" }
  | { status: "forbidden" };

export async function loadDeliveryClassDiagnosis(
  deliveryId: string,
  teacherId: string,
): Promise<ClassDiagnosisResult> {
  const service = createServiceSupabaseClient();

  const delivery = await service
    .from("assignment_deliveries")
    .select(
      "id, teacher_id, assignment_id, batch_id, class_diagnosis_snapshot, class_diagnosis_generated_at",
    )
    .eq("id", deliveryId)
    .maybeSingle();
  if (delivery.error) {
    throw delivery.error;
  }
  if (!delivery.data) {
    return { status: "not_found" };
  }
  if (delivery.data.teacher_id !== teacherId) {
    return { status: "forbidden" };
  }
  if (!(await teacherHasActivePlan(teacherId))) {
    return { status: "forbidden" };
  }

  const [assignment, batch] = await Promise.all([
    service.from("assignments").select("title").eq("id", delivery.data.assignment_id).maybeSingle(),
    service.from("batches").select("name").eq("id", delivery.data.batch_id).maybeSingle(),
  ]);
  if (assignment.error) throw assignment.error;
  if (batch.error) throw batch.error;

  const diagnosis =
    delivery.data.class_diagnosis_snapshot != null
      ? (delivery.data.class_diagnosis_snapshot as unknown as ClassDiagnosis)
      : null;

  return {
    status: "ok",
    data: {
      delivery_id: delivery.data.id,
      batch_id: delivery.data.batch_id,
      assignment_title: assignment.data?.title ?? "Untitled assignment",
      batch_name: batch.data?.name ?? "",
      generated_at: delivery.data.class_diagnosis_generated_at,
      diagnosis,
    },
  };
}
