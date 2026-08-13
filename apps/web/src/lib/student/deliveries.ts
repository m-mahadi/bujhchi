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
  has_diagram?: unknown;
  question_pdf_path?: unknown;
};

/** The student-safe snapshot fields, before per-student answer state is merged in. */
type BaseQuestion = Pick<
  StudentDeliveryQuestion,
  | "display_order"
  | "question_number"
  | "question_text"
  | "max_marks"
  | "has_diagram"
  | "question_pdf_path"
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
    has_diagram: raw.has_diagram === true,
    question_pdf_path:
      typeof raw.question_pdf_path === "string" && raw.question_pdf_path.trim().length > 0
        ? raw.question_pdf_path.trim()
        : null,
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
  status: string;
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
    .select("id, status, deadline, questions_snapshot, assignment_id, batch_id")
    .in("id", deliveryIds)
    .neq("status", "cancelled")
    // a teacher-archived delivery must disappear from the student side too
    .is("archived_at", null);
  if (deliveries.error) {
    throw deliveries.error;
  }
  const deliveryRows = (deliveries.data ?? []) as DeliveryRow[];
  if (deliveryRows.length === 0) {
    return [];
  }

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
    .select("id, status, deadline, questions_snapshot, assignment_id, batch_id")
    .eq("id", deliveryId)
    .neq("status", "cancelled")
    // a teacher-archived delivery must 404 on the student side too
    .is("archived_at", null)
    .maybeSingle();
  if (delivery.error) {
    throw delivery.error;
  }
  if (!delivery.data) {
    return null;
  }
  const deliveryRow = delivery.data as DeliveryRow;

  // assignment, batch, the question map, and the student's answer slots are all
  // independent given the delivery row + submission id — fetch them together.
  const [assignment, batch, aq, answers] = await Promise.all([
    service.from("assignments").select("title, grading_mode").eq("id", deliveryRow.assignment_id).maybeSingle(),
    service.from("batches").select("name").eq("id", deliveryRow.batch_id).maybeSingle(),
    // Map question_number -> assignment_question_id so each snapshot question
    // can be paired with the student's own submission_answer slot.
    service
      .from("assignment_questions")
      .select("id, question_number, response_type, online_options")
      .eq("assignment_id", deliveryRow.assignment_id),
    service
      .from("submission_answers")
      .select("id, assignment_question_id, status, awarded_marks, teacher_comment, teacher_annotations, online_response")
      .eq("submission_id", submissionId),
  ]);
  if (assignment.error) {
    throw assignment.error;
  }
  if (batch.error) {
    throw batch.error;
  }
  if (aq.error) {
    throw aq.error;
  }
  if (answers.error) {
    throw answers.error;
  }

  const { questions: baseQuestions, total_max_marks } = normalizeQuestionsSnapshot(
    deliveryRow.questions_snapshot,
  );

  const aqIdByNumber = new Map<string, string>();
  const onlineByNumber = new Map<string, { response_type: StudentDeliveryQuestion["response_type"]; online_options: string[] }>();
  for (const row of aq.data ?? []) {
    aqIdByNumber.set(String(row.question_number), row.id as string);
    onlineByNumber.set(String(row.question_number), { response_type: row.response_type as StudentDeliveryQuestion["response_type"], online_options: Array.isArray(row.online_options) ? row.online_options.map(String) : [] });
  }
  type AnswerSlot = { id: string; status: string; awarded_marks: number | null; teacher_comment: string | null; teacher_annotations: unknown; online_response: unknown };
  const answerByAqId = new Map<string, AnswerSlot>();
  for (const row of answers.data ?? []) {
    answerByAqId.set(row.assignment_question_id as string, {
      id: row.id as string,
      status: row.status as string,
      awarded_marks: (row.awarded_marks as number | null) ?? null,
      teacher_comment: (row.teacher_comment as string | null) ?? null,
      teacher_annotations: row.teacher_annotations,
      online_response: row.online_response,
    });
  }

  const released = submissionStatus === "results_ready" && submission.data.results_ready_at != null;

  // Per-question student feedback (never teacher_feedback / mark scheme):
  // grade_results reached via the current answer_upload of each
  // submission_answer. Live grading (034) marks answers while the delivery is
  // still open, so the student's OWN per-question grade is visible as soon as
  // it exists — release only gates the whole-delivery summary semantics.
  const feedbackByAnswerId = new Map<string, { student_feedback: string; tags: string[] }>();
  const imageIdsByAnswerId = new Map<string, string[]>();
  const rubricItemsByAnswerId = new Map<string, Array<{ label: string; points: number }>>();
  {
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
        const images = await service.from("answer_upload_images").select("id, answer_upload_id, page_order").in("answer_upload_id", uploadIds).order("page_order");
        if (images.error) throw images.error;
        for (const image of images.data ?? []) {
          const answerId = subAnswerByUploadId.get(image.answer_upload_id as string);
          if (answerId) imageIdsByAnswerId.set(answerId, [...(imageIdsByAnswerId.get(answerId) ?? []), image.id as string]);
        }
        const grades = await service
          .from("grade_results")
          .select("answer_upload_id, student_feedback, tags, results_released_at")
          .in("answer_upload_id", uploadIds);
        if (grades.error) {
          throw grades.error;
        }
        for (const g of grades.data ?? []) {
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

  // Rubric labels and points are student-safe feedback only after the teacher
  // publishes the delivery. Internal rubric notes and unapplied items never
  // cross this boundary.
  if (released) {
    const answerIds = [...answerByAqId.values()].map((answer) => answer.id);
    if (answerIds.length > 0) {
      const marks = await service
        .from("submission_answer_rubric_marks")
        .select("submission_answer_id, rubric_item_id")
        .in("submission_answer_id", answerIds);
      if (marks.error) throw marks.error;
      const rubricIds = [...new Set((marks.data ?? []).map((mark) => mark.rubric_item_id as string))];
      if (rubricIds.length > 0) {
        const items = await service
          .from("assignment_question_rubric_items")
          .select("id, label, points, seq")
          .in("id", rubricIds)
          .order("seq");
        if (items.error) throw items.error;
        const itemById = new Map((items.data ?? []).map((item) => [item.id as string, {
          label: item.label as string,
          points: item.points as number,
        }]));
        for (const mark of marks.data ?? []) {
          const item = itemById.get(mark.rubric_item_id as string);
          if (!item) continue;
          const answerId = mark.submission_answer_id as string;
          rubricItemsByAnswerId.set(answerId, [...(rubricItemsByAnswerId.get(answerId) ?? []), item]);
        }
      }
    }
  }

  // Terminal answer states carry a visible verdict pre-release.
  const GRADED_STATUSES = new Set(["graded", "blank", "input_unreadable"]);
  const teacherPublishedMode = assignment.data?.grading_mode === "manual" || assignment.data?.grading_mode === "ai_assist";

  let awardedTotal: number | null = null;
  const questions: StudentDeliveryQuestion[] = baseQuestions.map((q) => {
    const aqId = aqIdByNumber.get(q.question_number);
    const slot = aqId ? answerByAqId.get(aqId) : undefined;
    const visible = released || (!teacherPublishedMode && slot != null && GRADED_STATUSES.has(slot.status));
    const fb = slot && visible ? feedbackByAnswerId.get(slot.id) : undefined;
    const awarded = visible ? (slot?.awarded_marks ?? null) : null;
    if (typeof awarded === "number") {
      awardedTotal = (awardedTotal ?? 0) + awarded;
    }
    return {
      ...q,
      submission_answer_id: slot?.id ?? "",
      answer_status: slot?.status ?? "not_started",
      awarded_marks: awarded,
      student_feedback: visible ? (fb?.student_feedback ?? slot?.teacher_comment ?? null) : null,
      tags: visible ? (fb?.tags ?? []) : [],
      applied_rubric_items: released && slot ? (rubricItemsByAnswerId.get(slot.id) ?? []) : [],
      annotations: released && slot && Array.isArray(slot.teacher_annotations) ? slot.teacher_annotations as StudentDeliveryQuestion["annotations"] : [],
      answer_image_ids: released && slot ? (imageIdsByAnswerId.get(slot.id) ?? []) : [],
      response_type: onlineByNumber.get(q.question_number)?.response_type ?? "file_upload",
      online_options: onlineByNumber.get(q.question_number)?.online_options ?? [],
      online_response: slot?.online_response && typeof slot.online_response === "object" ? slot.online_response as StudentDeliveryQuestion["online_response"] : null,
    };
  });
  if (released && awardedTotal == null) {
    awardedTotal = 0;
  }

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
