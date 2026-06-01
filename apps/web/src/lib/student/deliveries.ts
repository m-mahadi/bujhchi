import type {
  StudentDeliveryDetailResponse,
  StudentDeliveryListItem,
  StudentDeliveryQuestion,
} from "@bujhchi/contracts";

import { createServiceSupabaseClient } from "../api/supabase";

// The student read path never touches `delivery_grading_snapshot` (the
// worker/teacher-only mark scheme). It reads only `questions_snapshot`, which
// Block 22 writes student-safe (question text + marks, no mark scheme).

type RawSnapshotQuestion = {
  display_order?: unknown;
  question_number?: unknown;
  question_text?: unknown;
  max_marks?: unknown;
};

function toQuestion(raw: RawSnapshotQuestion, index: number): StudentDeliveryQuestion {
  const displayOrder = Number(raw.display_order);
  const maxMarks = Number(raw.max_marks);
  return {
    display_order: Number.isFinite(displayOrder) ? displayOrder : index + 1,
    question_number:
      typeof raw.question_number === "string"
        ? raw.question_number
        : String(raw.question_number ?? index + 1),
    question_text: typeof raw.question_text === "string" ? raw.question_text : "",
    max_marks: Number.isFinite(maxMarks) ? maxMarks : 0,
  };
}

/**
 * Normalizes both snapshot shapes the codebase can hold (mirroring how the
 * Block 18 backfill worker normalizes them):
 *  - Block 22 object form: `{ schema_version, questions: [...], total_max_marks }`
 *  - legacy top-level array form: `[ { ... } ]`
 */
export function normalizeQuestionsSnapshot(snapshot: unknown): {
  questions: StudentDeliveryQuestion[];
  total_max_marks: number;
} {
  let rawQuestions: RawSnapshotQuestion[] = [];
  let declaredTotal: number | null = null;

  if (Array.isArray(snapshot)) {
    rawQuestions = snapshot as RawSnapshotQuestion[];
  } else if (snapshot && typeof snapshot === "object") {
    const obj = snapshot as { questions?: unknown; total_max_marks?: unknown };
    if (Array.isArray(obj.questions)) {
      rawQuestions = obj.questions as RawSnapshotQuestion[];
    }
    const total = Number(obj.total_max_marks);
    if (Number.isFinite(total)) {
      declaredTotal = total;
    }
  }

  const questions = rawQuestions
    .map((raw, index) => toQuestion(raw, index))
    .sort((a, b) => a.display_order - b.display_order);

  const total_max_marks =
    declaredTotal ?? questions.reduce((sum, question) => sum + question.max_marks, 0);

  return { questions, total_max_marks };
}

type DeliveryRow = {
  id: string;
  deadline: string;
  questions_snapshot: unknown;
  assignment_id: string;
  batch_id: string;
};

function uniq(values: string[]): string[] {
  return [...new Set(values)];
}

/**
 * Lists every delivery the student has a submission slot for, joined to the
 * assignment title and batch name. A submission row is the authoritative proof
 * that the student may see the delivery (it is exactly what
 * `private.student_can_read_delivery` checks), so we scope by it.
 */
export async function listStudentDeliveries(
  studentId: string,
): Promise<StudentDeliveryListItem[]> {
  const service = createServiceSupabaseClient();

  const submissions = await service
    .from("submissions")
    .select("status, assignment_delivery_id")
    .eq("student_id", studentId);
  if (submissions.error) {
    throw submissions.error;
  }
  const submissionRows = submissions.data ?? [];
  if (submissionRows.length === 0) {
    return [];
  }

  const deliveryIds = uniq(submissionRows.map((row) => row.assignment_delivery_id));
  const deliveries = await service
    .from("assignment_deliveries")
    .select("id, deadline, questions_snapshot, assignment_id, batch_id")
    .in("id", deliveryIds);
  if (deliveries.error) {
    throw deliveries.error;
  }
  const deliveryRows = (deliveries.data ?? []) as DeliveryRow[];
  const deliveryById = new Map<string, DeliveryRow>();
  for (const delivery of deliveryRows) {
    deliveryById.set(delivery.id, delivery);
  }

  const assignmentIds = uniq(deliveryRows.map((row) => row.assignment_id));
  const batchIds = uniq(deliveryRows.map((row) => row.batch_id));

  const [assignments, batches] = await Promise.all([
    service.from("assignments").select("id, title").in("id", assignmentIds),
    service.from("batches").select("id, name").in("id", batchIds),
  ]);
  if (assignments.error) {
    throw assignments.error;
  }
  if (batches.error) {
    throw batches.error;
  }

  const titleById = new Map<string, string>();
  for (const assignment of assignments.data ?? []) {
    titleById.set(assignment.id, assignment.title);
  }
  const nameById = new Map<string, string>();
  for (const batch of batches.data ?? []) {
    nameById.set(batch.id, batch.name);
  }

  const items: StudentDeliveryListItem[] = [];
  for (const submission of submissionRows) {
    const delivery = deliveryById.get(submission.assignment_delivery_id);
    if (!delivery) {
      continue;
    }
    const { questions, total_max_marks } = normalizeQuestionsSnapshot(
      delivery.questions_snapshot,
    );
    items.push({
      delivery_id: delivery.id,
      assignment_title: titleById.get(delivery.assignment_id) ?? "Untitled assignment",
      batch_name: nameById.get(delivery.batch_id) ?? "",
      deadline: delivery.deadline,
      submission_status: submission.status,
      question_count: questions.length,
      total_max_marks,
    });
  }

  // Soonest deadline first.
  items.sort((a, b) => Date.parse(a.deadline) - Date.parse(b.deadline));
  return items;
}

/**
 * Returns the student-safe question view for one delivery, or `null` when the
 * student has no submission for it (so the route returns 404 without leaking
 * whether the delivery exists for someone else).
 */
export async function getStudentDelivery(
  studentId: string,
  deliveryId: string,
): Promise<StudentDeliveryDetailResponse | null> {
  const service = createServiceSupabaseClient();

  const submission = await service
    .from("submissions")
    .select("status")
    .eq("student_id", studentId)
    .eq("assignment_delivery_id", deliveryId)
    .maybeSingle();
  if (submission.error) {
    throw submission.error;
  }
  if (!submission.data) {
    return null;
  }

  const delivery = await service
    .from("assignment_deliveries")
    .select("id, deadline, questions_snapshot, assignment_id, batch_id")
    .eq("id", deliveryId)
    .maybeSingle();
  if (delivery.error) {
    throw delivery.error;
  }
  if (!delivery.data) {
    return null;
  }
  const deliveryRow = delivery.data as DeliveryRow;

  const [assignment, batch] = await Promise.all([
    service.from("assignments").select("title").eq("id", deliveryRow.assignment_id).maybeSingle(),
    service.from("batches").select("name").eq("id", deliveryRow.batch_id).maybeSingle(),
  ]);
  if (assignment.error) {
    throw assignment.error;
  }
  if (batch.error) {
    throw batch.error;
  }

  const { questions, total_max_marks } = normalizeQuestionsSnapshot(
    deliveryRow.questions_snapshot,
  );

  return {
    delivery_id: deliveryRow.id,
    assignment_title: assignment.data?.title ?? "Untitled assignment",
    batch_name: batch.data?.name ?? "",
    deadline: deliveryRow.deadline,
    submission_status: submission.data.status,
    question_count: questions.length,
    total_max_marks,
    questions,
  };
}
