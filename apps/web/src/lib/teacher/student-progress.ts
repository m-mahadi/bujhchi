import { createServiceSupabaseClient } from "../api/supabase";
import { teacherHasActivePlan } from "../assignments/assignment-ownership";

// Block 31 — Student Progress (teacher web).
//
// One student's deliveries within one batch, with marks and weak-point tags.
// Service client + explicit `batch.teacher_id` ownership (same pattern as
// Blocks 29/30). Marks come from `submission_answers`; weak tags from
// `grade_results.tags` via the current `answer_uploads`. Never reads
// `teacher_feedback` or the mark scheme.

export type StudentProgressRowStatus =
  | "graded"
  | "missed"
  | "processing"
  | "in_progress"
  | "not_started";

export type StudentProgressDelivery = {
  delivery_id: string;
  assignment_title: string;
  deadline: string;
  submission_status: string;
  row_status: StudentProgressRowStatus;
  total_awarded: number | null;
  total_max: number;
  percent: number | null;
  weak_tags: string[];
  evidence_answer_ids: string[];
};

export type StudentProgressData = {
  student_id: string;
  student_name: string;
  batch_id: string;
  batch_name: string;
  deliveries: StudentProgressDelivery[];
};

export type StudentProgressResult =
  | { status: "ok"; data: StudentProgressData }
  | { status: "not_found" }
  | { status: "forbidden" };

type AnswerRow = {
  submission_id: string;
  id: string;
  awarded_marks: number | null;
  max_marks: number;
  status: string;
};

function rowStatusFor(submissionStatus: string): StudentProgressRowStatus {
  switch (submissionStatus) {
    case "missed_not_submitted":
      return "missed";
    case "results_ready":
      return "graded";
    case "submitted":
    case "locked_for_processing":
      return "processing";
    case "in_progress":
      return "in_progress";
    default:
      return "not_started";
  }
}

export async function loadStudentProgress(
  teacherId: string,
  studentId: string,
  batchId: string,
): Promise<StudentProgressResult> {
  const service = createServiceSupabaseClient();

  const batch = await service
    .from("batches")
    .select("id, teacher_id, name")
    .eq("id", batchId)
    .maybeSingle();
  if (batch.error) {
    throw batch.error;
  }
  if (!batch.data) {
    return { status: "not_found" };
  }
  if (batch.data.teacher_id !== teacherId) {
    return { status: "forbidden" };
  }
  if (!(await teacherHasActivePlan(teacherId))) {
    return { status: "forbidden" };
  }

  const student = await service
    .from("students")
    .select("id, full_name")
    .eq("id", studentId)
    .maybeSingle();
  if (student.error) {
    throw student.error;
  }
  if (!student.data) {
    return { status: "not_found" };
  }

  // The student's submissions in this batch are the authoritative set of
  // deliveries to show (submissions carry the denormalized batch_id).
  const submissions = await service
    .from("submissions")
    .select("id, assignment_delivery_id, status")
    .eq("student_id", studentId)
    .eq("batch_id", batchId);
  if (submissions.error) {
    throw submissions.error;
  }
  const submissionRows = submissions.data ?? [];

  if (submissionRows.length === 0) {
    return {
      status: "ok",
      data: {
        student_id: student.data.id,
        student_name: student.data.full_name,
        batch_id: batch.data.id,
        batch_name: batch.data.name,
        deliveries: [],
      },
    };
  }

  const submissionIds = submissionRows.map((row) => row.id);
  const deliveryIds = [...new Set(submissionRows.map((row) => row.assignment_delivery_id))];

  const [deliveries, answers] = await Promise.all([
    service.from("assignment_deliveries").select("id, assignment_id, deadline").in("id", deliveryIds),
    service
      .from("submission_answers")
      .select("submission_id, id, awarded_marks, max_marks, status")
      .in("submission_id", submissionIds),
  ]);
  if (deliveries.error) throw deliveries.error;
  if (answers.error) throw answers.error;

  const deliveryRows = deliveries.data ?? [];
  const assignmentIds = [...new Set(deliveryRows.map((row) => row.assignment_id))];
  const assignments =
    assignmentIds.length > 0
      ? await service.from("assignments").select("id, title").in("id", assignmentIds)
      : { data: [], error: null };
  if (assignments.error) throw assignments.error;
  const titleById = new Map<string, string>();
  for (const row of assignments.data ?? []) {
    titleById.set(row.id, row.title);
  }
  const deliveryById = new Map<string, { assignment_id: string; deadline: string }>();
  for (const row of deliveryRows) {
    deliveryById.set(row.id, { assignment_id: row.assignment_id, deadline: row.deadline });
  }

  const answerRows = (answers.data ?? []) as AnswerRow[];
  const answersBySubmission = new Map<string, AnswerRow[]>();
  for (const answer of answerRows) {
    const list = answersBySubmission.get(answer.submission_id) ?? [];
    list.push(answer);
    answersBySubmission.set(answer.submission_id, list);
  }

  // Weak-point tags: grade_results.tags reached via the current upload per answer.
  const answerIds = answerRows.map((row) => row.id);
  const uploads =
    answerIds.length > 0
      ? await service
          .from("answer_uploads")
          .select("id, submission_answer_id")
          .in("submission_answer_id", answerIds)
          .eq("is_current", true)
      : { data: [], error: null };
  if (uploads.error) throw uploads.error;
  const uploadRows = uploads.data ?? [];
  const answerByUpload = new Map<string, string>();
  for (const row of uploadRows) {
    answerByUpload.set(row.id, row.submission_answer_id);
  }
  const uploadIds = uploadRows.map((row) => row.id);
  const grades =
    uploadIds.length > 0
      ? await service.from("grade_results").select("answer_upload_id, tags").in("answer_upload_id", uploadIds)
      : { data: [], error: null };
  if (grades.error) throw grades.error;
  const tagsByAnswer = new Map<string, string[]>();
  for (const row of grades.data ?? []) {
    const answerId = answerByUpload.get(row.answer_upload_id);
    if (!answerId) {
      continue;
    }
    const tags = Array.isArray(row.tags)
      ? (row.tags as unknown[]).filter((tag): tag is string => typeof tag === "string")
      : [];
    tagsByAnswer.set(answerId, tags);
  }

  const deliveriesOut: StudentProgressDelivery[] = submissionRows.map((submission) => {
    const meta = deliveryById.get(submission.assignment_delivery_id);
    const rowStatus = rowStatusFor(submission.status);
    const submissionAnswers = answersBySubmission.get(submission.id) ?? [];

    let gradedTotal = 0;
    let totalMax = 0;
    const weakTags = new Set<string>();
    for (const answer of submissionAnswers) {
      if (
        answer.status === "graded" ||
        answer.status === "blank" ||
        answer.status === "input_unreadable"
      ) {
        gradedTotal += answer.awarded_marks ?? 0;
        totalMax += answer.max_marks;
      } else {
        totalMax += answer.max_marks;
      }
      for (const tag of tagsByAnswer.get(answer.id) ?? []) {
        weakTags.add(tag);
      }
    }

    const totalAwarded = rowStatus === "graded" ? gradedTotal : null;
    const percent =
      rowStatus === "graded" && totalMax > 0 ? Math.round((gradedTotal / totalMax) * 100) : null;

    return {
      delivery_id: submission.assignment_delivery_id,
      assignment_title: meta ? (titleById.get(meta.assignment_id) ?? "Untitled assignment") : "Untitled assignment",
      deadline: meta?.deadline ?? "",
      submission_status: submission.status,
      row_status: rowStatus,
      total_awarded: totalAwarded,
      total_max: totalMax,
      percent,
      weak_tags: [...weakTags].sort(),
      evidence_answer_ids: submissionAnswers.map((answer) => answer.id),
    };
  });

  // Newest deadline first.
  deliveriesOut.sort((a, b) => Date.parse(b.deadline) - Date.parse(a.deadline));

  return {
    status: "ok",
    data: {
      student_id: student.data.id,
      student_name: student.data.full_name,
      batch_id: batch.data.id,
      batch_name: batch.data.name,
      deliveries: deliveriesOut,
    },
  };
}
