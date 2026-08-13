import { createServiceSupabaseClient } from "../api/supabase";
import { teacherHasActivePlan } from "../assignments/assignment-ownership";

// Block 29 — Full Results (teacher web).
//
// Teachers have no RLS read on `submission_answers` or `grade_results` (those
// are admin-only in migration 012), so this loader uses the service-role client
// and enforces ownership explicitly — exactly the pattern the student delivery
// read path uses. The per-question marks come from `submission_answers`
// (awarded_marks / max_marks / status), which the Block 28 grading worker writes
// alongside `grade_results`; this screen never reads `grade_results` and so the
// teacher-only `teacher_feedback` never enters this path. The column set comes
// from `assignment_questions` selecting only student-safe columns — `rubric_notes`
// (the mark scheme) is never selected here.

export type ResultCell =
  | { kind: "graded"; awarded: number; max: number; answer_id: string }
  | { kind: "blank"; answer_id: string }
  | { kind: "unreadable"; answer_id: string }
  | { kind: "failed"; answer_id: string }
  | { kind: "pending" }
  | { kind: "missed" };

export type RowStatus = "graded" | "graded_unpublished" | "missed" | "processing" | "in_progress" | "not_started";

export type ResultColumn = {
  assignment_question_id: string;
  question_number: string;
  display_order: number;
  max_marks: number;
};

export type ResultRow = {
  student_id: string;
  student_name: string;
  submission_status: string;
  row_status: RowStatus;
  cells: ResultCell[];
  total_awarded: number | null;
  percent: number | null;
};

export type FullResultsData = {
  delivery_id: string;
  assignment_title: string;
  batch_name: string;
  deadline: string;
  total_max_marks: number;
  columns: ResultColumn[];
  rows: ResultRow[];
  student_count: number;
  submitted_count: number;
  graded_average: number | null;
  grading_mode: string;
  grades_published_at: string | null;
  all_answers_graded: boolean;
  question_statistics: Array<{
    assignment_question_id: string;
    question_number: string;
    graded_count: number;
    score_distribution: Array<{ score: number; count: number; percent: number }>;
    rubric_frequencies: Array<{ rubric_item_id: string; label: string; points: number; lost_count: number; lost_percent: number }>;
  }>;
};

export type FullResultsResult =
  | { status: "ok"; data: FullResultsData }
  | { status: "not_found" }
  | { status: "forbidden" };

type AnswerRow = {
  id: string;
  submission_id: string;
  assignment_question_id: string;
  awarded_marks: number | null;
  status: string;
};

function rowStatusFor(submissionStatus: string): RowStatus {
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

function cellFor(answer: AnswerRow | undefined, maxMarks: number): ResultCell {
  if (!answer) {
    return { kind: "pending" };
  }
  switch (answer.status) {
    case "graded":
      return { kind: "graded", awarded: answer.awarded_marks ?? 0, max: maxMarks, answer_id: answer.id };
    case "blank":
      return { kind: "blank", answer_id: answer.id };
    case "input_unreadable":
      return { kind: "unreadable", answer_id: answer.id };
    case "system_failure":
      return { kind: "failed", answer_id: answer.id };
    default:
      return { kind: "pending" };
  }
}

/**
 * Builds the per-student-per-question grid for one delivery.
 *
 * Returns `forbidden` when the delivery belongs to a different teacher (the
 * Block 29 "a different teacher cannot load this page → 403" guard) and
 * `not_found` when no such delivery exists.
 */
export async function loadDeliveryFullResults(
  deliveryId: string,
  teacherId: string,
): Promise<FullResultsResult> {
  const service = createServiceSupabaseClient();

  const delivery = await service
    .from("assignment_deliveries")
    .select("id, teacher_id, assignment_id, batch_id, deadline, grades_published_at")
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

  const [assignment, batch, questions, submissions] = await Promise.all([
    service.from("assignments").select("title, grading_mode").eq("id", delivery.data.assignment_id).maybeSingle(),
    service.from("batches").select("name").eq("id", delivery.data.batch_id).maybeSingle(),
    service
      .from("assignment_questions")
      .select("id, question_number, display_order, max_marks")
      .eq("assignment_id", delivery.data.assignment_id)
      .eq("is_selected", true),
    service
      .from("submissions")
      .select("id, student_id, status")
      .eq("assignment_delivery_id", deliveryId),
  ]);
  if (assignment.error) throw assignment.error;
  if (batch.error) throw batch.error;
  if (questions.error) throw questions.error;
  if (submissions.error) throw submissions.error;

  const columns: ResultColumn[] = (questions.data ?? [])
    .map((q) => ({
      assignment_question_id: q.id,
      question_number: String(q.question_number),
      display_order: Number(q.display_order),
      max_marks: Number(q.max_marks),
    }))
    .sort((a, b) => a.display_order - b.display_order);

  const totalMaxMarks = columns.reduce((sum, column) => sum + column.max_marks, 0);
  const gradingMode = assignment.data?.grading_mode ?? "ai";

  const submissionRows = submissions.data ?? [];
  const submissionIds = submissionRows.map((row) => row.id);
  const studentIds = [...new Set(submissionRows.map((row) => row.student_id))];

  const [answers, students] = await Promise.all([
    submissionIds.length > 0
      ? service
          .from("submission_answers")
          .select("id, submission_id, assignment_question_id, awarded_marks, status")
          .in("submission_id", submissionIds)
      : Promise.resolve({ data: [] as AnswerRow[], error: null }),
    studentIds.length > 0
      ? service.from("students").select("id, full_name").in("id", studentIds)
      : Promise.resolve({ data: [] as { id: string; full_name: string }[], error: null }),
  ]);
  if (answers.error) throw answers.error;
  if (students.error) throw students.error;

  const nameById = new Map<string, string>();
  for (const student of students.data ?? []) {
    nameById.set(student.id, student.full_name);
  }

  // submission_id -> (assignment_question_id -> answer)
  const answersBySubmission = new Map<string, Map<string, AnswerRow>>();
  for (const raw of answers.data ?? []) {
    const answer = raw as AnswerRow;
    let perQuestion = answersBySubmission.get(answer.submission_id);
    if (!perQuestion) {
      perQuestion = new Map<string, AnswerRow>();
      answersBySubmission.set(answer.submission_id, perQuestion);
    }
    perQuestion.set(answer.assignment_question_id, answer);
  }

  const rows: ResultRow[] = submissionRows.map((submission) => {
    const perQuestion = answersBySubmission.get(submission.id);
    const rowAnswers = [...(perQuestion?.values() ?? [])];
    const rowStatus =
      gradingMode !== "ai"
      && ["submitted", "locked_for_processing"].includes(submission.status)
      && rowAnswers.length > 0
      && rowAnswers.every((answer) => answer.status === "graded")
        ? "graded_unpublished"
        : rowStatusFor(submission.status);

    if (rowStatus === "missed") {
      return {
        student_id: submission.student_id,
        student_name: nameById.get(submission.student_id) ?? "Unknown student",
        submission_status: submission.status,
        row_status: rowStatus,
        cells: columns.map(() => ({ kind: "missed" }) as ResultCell),
        total_awarded: null,
        percent: null,
      };
    }

    let gradedTotal = 0;
    const cells = columns.map((column) => {
      const cell = cellFor(perQuestion?.get(column.assignment_question_id), column.max_marks);
      if (cell.kind === "graded") {
        gradedTotal += cell.awarded;
      }
      return cell;
    });

    // A total/percent is only meaningful once every answer is graded;
    // for submitted-but-not-yet-graded rows a "0/40" would read as a real zero.
    const hasTotal = rowStatus === "graded" || rowStatus === "graded_unpublished";
    const totalAwarded = hasTotal ? gradedTotal : null;
    const percent =
      hasTotal && totalMaxMarks > 0
        ? Math.round((gradedTotal / totalMaxMarks) * 100)
        : null;

    return {
      student_id: submission.student_id,
      student_name: nameById.get(submission.student_id) ?? "Unknown student",
      submission_status: submission.status,
      row_status: rowStatus,
      cells,
      total_awarded: totalAwarded,
      percent,
    };
  });

  rows.sort((a, b) => a.student_name.localeCompare(b.student_name));

  const submittedCount = submissionRows.filter((row) =>
    ["submitted", "locked_for_processing", "results_ready"].includes(row.status),
  ).length;
  const expectedAnswerCount = submissionRows.length * columns.length;
  const allAnswersGraded = expectedAnswerCount > 0
    && (answers.data ?? []).length === expectedAnswerCount
    && (answers.data ?? []).every((answer) => answer.status === "graded");

  const gradedTotals = rows
    .filter((row) => row.row_status === "graded" && row.total_awarded !== null)
    .map((row) => row.total_awarded as number);
  const gradedAverage =
    gradedTotals.length > 0
      ? Math.round(gradedTotals.reduce((sum, value) => sum + value, 0) / gradedTotals.length)
      : null;

  const answerRows = (answers.data ?? []) as AnswerRow[];
  const gradedAnswers = answerRows.filter((answer) => answer.status === "graded");
  const gradedAnswerIds = gradedAnswers.map((answer) => answer.id);
  const questionIds = columns.map((column) => column.assignment_question_id);
  const [rubricItems, rubricMarks] = await Promise.all([
    questionIds.length ? service.from("assignment_question_rubric_items").select("id, assignment_question_id, label, points, seq").in("assignment_question_id", questionIds).order("seq") : Promise.resolve({ data: [], error: null }),
    gradedAnswerIds.length ? service.from("submission_answer_rubric_marks").select("submission_answer_id, rubric_item_id").in("submission_answer_id", gradedAnswerIds) : Promise.resolve({ data: [], error: null }),
  ]);
  if (rubricItems.error) throw rubricItems.error;
  if (rubricMarks.error) throw rubricMarks.error;
  const appliedByItem = new Map<string, Set<string>>();
  for (const mark of rubricMarks.data ?? []) {
    const set = appliedByItem.get(mark.rubric_item_id) ?? new Set<string>(); set.add(mark.submission_answer_id); appliedByItem.set(mark.rubric_item_id, set);
  }
  const questionStatistics = columns.map((column) => {
    const questionAnswers = gradedAnswers.filter((answer) => answer.assignment_question_id === column.assignment_question_id);
    const counts = new Map<number, number>();
    for (const answer of questionAnswers) counts.set(answer.awarded_marks ?? 0, (counts.get(answer.awarded_marks ?? 0) ?? 0) + 1);
    return {
      assignment_question_id: column.assignment_question_id,
      question_number: column.question_number,
      graded_count: questionAnswers.length,
      score_distribution: [...counts.entries()].sort((a, b) => a[0] - b[0]).map(([score, count]) => ({ score, count, percent: questionAnswers.length ? Math.round(count / questionAnswers.length * 100) : 0 })),
      rubric_frequencies: (rubricItems.data ?? []).filter((item) => item.assignment_question_id === column.assignment_question_id).map((item) => {
        const applied = appliedByItem.get(item.id)?.size ?? 0;
        const lost = item.points > 0 ? questionAnswers.length - applied : applied;
        return { rubric_item_id: item.id, label: item.label, points: item.points, lost_count: lost, lost_percent: questionAnswers.length ? Math.round(lost / questionAnswers.length * 100) : 0 };
      }),
    };
  });

  return {
    status: "ok",
    data: {
      delivery_id: delivery.data.id,
      assignment_title: assignment.data?.title ?? "Untitled assignment",
      batch_name: batch.data?.name ?? "",
      deadline: delivery.data.deadline,
      total_max_marks: totalMaxMarks,
      columns,
      rows,
      student_count: submissionRows.length,
      submitted_count: submittedCount,
      graded_average: gradedAverage,
      grading_mode: gradingMode,
      grades_published_at: delivery.data.grades_published_at ?? null,
      all_answers_graded: allAnswersGraded,
      question_statistics: questionStatistics,
    },
  };
}
