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

/** The student-safe snapshot fields, before per-student answer state is merged in. */
type BaseQuestion = Pick<
  StudentDeliveryQuestion,
  "display_order" | "question_number" | "question_text" | "max_marks"
>;

function toQuestion(raw: RawSnapshotQuestion, index: number): BaseQuestion {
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
  questions: BaseQuestion[];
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
    .select("id, status, results_ready_at")
    .eq("student_id", studentId)
    .eq("assignment_delivery_id", deliveryId)
    .maybeSingle();
  if (submission.error) {
    throw submission.error;
  }
  if (!submission.data) {
    return null;
  }
  const submissionId = submission.data.id as string;
  const submissionStatus = submission.data.status as string;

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

  const { questions: baseQuestions, total_max_marks } = normalizeQuestionsSnapshot(
    deliveryRow.questions_snapshot,
  );

  // Map question_number -> assignment_question_id so each snapshot question can
  // be paired with the student's own submission_answer slot.
  const aq = await service
    .from("assignment_questions")
    .select("id, question_number")
    .eq("assignment_id", deliveryRow.assignment_id);
  if (aq.error) {
    throw aq.error;
  }
  const aqIdByNumber = new Map<string, string>();
  for (const row of aq.data ?? []) {
    aqIdByNumber.set(String(row.question_number), row.id as string);
  }

  const answers = await service
    .from("submission_answers")
    .select("id, assignment_question_id, status, awarded_marks")
    .eq("submission_id", submissionId);
  if (answers.error) {
    throw answers.error;
  }
  type AnswerSlot = { id: string; status: string; awarded_marks: number | null };
  const answerByAqId = new Map<string, AnswerSlot>();
  for (const row of answers.data ?? []) {
    answerByAqId.set(row.assignment_question_id as string, {
      id: row.id as string,
      status: row.status as string,
      awarded_marks: (row.awarded_marks as number | null) ?? null,
    });
  }

  const released = submissionStatus === "results_ready" && submission.data.results_ready_at != null;

  // Released student feedback (never teacher_feedback / mark scheme): grade_results
  // reached via the current answer_upload of each submission_answer.
  const feedbackByAnswerId = new Map<string, { student_feedback: string; tags: string[] }>();
  if (released) {
    const answerIds = [...answerByAqId.values()].map((a) => a.id);
    if (answerIds.length > 0) {
      const uploads = await service
        .from("answer_uploads")
        .select("id, submission_answer_id")
        .in("submission_answer_id", answerIds)
        .eq("is_current", true);
      if (uploads.error) {
        throw uploads.error;
      }
      const subAnswerByUploadId = new Map<string, string>();
      for (const u of uploads.data ?? []) {
        subAnswerByUploadId.set(u.id as string, u.submission_answer_id as string);
      }
      const uploadIds = [...subAnswerByUploadId.keys()];
      if (uploadIds.length > 0) {
        const grades = await service
          .from("grade_results")
          .select("answer_upload_id, student_feedback, tags, results_released_at")
          .in("answer_upload_id", uploadIds);
        if (grades.error) {
          throw grades.error;
        }
        for (const g of grades.data ?? []) {
          if (!g.results_released_at) {
            continue;
          }
          const saId = subAnswerByUploadId.get(g.answer_upload_id as string);
          if (!saId) {
            continue;
          }
          feedbackByAnswerId.set(saId, {
            student_feedback: typeof g.student_feedback === "string" ? g.student_feedback : "",
            tags: Array.isArray(g.tags) ? (g.tags as unknown[]).map((t) => String(t)) : [],
          });
        }
      }
    }
  }

  let awardedTotal = released ? 0 : null;
  const questions: StudentDeliveryQuestion[] = baseQuestions.map((q) => {
    const aqId = aqIdByNumber.get(q.question_number);
    const slot = aqId ? answerByAqId.get(aqId) : undefined;
    const fb = slot ? feedbackByAnswerId.get(slot.id) : undefined;
    const awarded = released ? (slot?.awarded_marks ?? null) : null;
    if (released && typeof awarded === "number") {
      awardedTotal = (awardedTotal ?? 0) + awarded;
    }
    return {
      ...q,
      submission_answer_id: slot?.id ?? "",
      answer_status: slot?.status ?? "not_started",
      awarded_marks: awarded,
      student_feedback: released ? (fb?.student_feedback ?? null) : null,
      tags: released ? (fb?.tags ?? []) : [],
    };
  });

  return {
    delivery_id: deliveryRow.id,
    assignment_title: assignment.data?.title ?? "Untitled assignment",
    batch_name: batch.data?.name ?? "",
    deadline: deliveryRow.deadline,
    submission_id: submissionId,
    submission_status: submissionStatus,
    results_released: released,
    question_count: questions.length,
    total_max_marks,
    awarded_total: awardedTotal,
    questions,
  };
}
