import { createServiceSupabaseClient } from "../api/supabase";
import { teacherHasActivePlan } from "../assignments/assignment-ownership";
import { createQuestionPdfSignedUrlFromPath } from "../question-bank/pdf";
import { normalizeQuestionsSnapshot } from "./deliveries";

export const QUESTION_PDF_READ_URL_TTL_SECONDS = 120;

type Caller = { role: "teacher"; id: string } | { role: "student"; id: string };

type QuestionPdfLookupResult =
  | { ok: true; signedUrl: string; expiresInSeconds: number }
  | { ok: false; reason: "forbidden" | "not_found" | "storage_failed" };

type SubmissionAnswerRow = {
  id: string;
  assignment_question_id: string;
  submission_id: string;
};

type SubmissionRow = {
  id: string;
  student_id: string;
  teacher_id: string;
  assignment_delivery_id: string;
};

/**
 * Loads the frozen student-visible question-paper PDF for one submission answer.
 * The signed URL is always derived from `assignment_deliveries.questions_snapshot`
 * so later question-bank edits cannot change an already-delivered assignment.
 */
export async function loadStudentQuestionPdf(
  caller: Caller,
  submissionAnswerId: string,
): Promise<QuestionPdfLookupResult> {
  const service = createServiceSupabaseClient();

  const answer = await service
    .from("submission_answers")
    .select("id, assignment_question_id, submission_id")
    .eq("id", submissionAnswerId)
    .maybeSingle();
  if (answer.error) {
    throw answer.error;
  }
  if (!answer.data) {
    return { ok: false, reason: "not_found" };
  }
  const answerRow = answer.data as SubmissionAnswerRow;

  const submission = await service
    .from("submissions")
    .select("id, student_id, teacher_id, assignment_delivery_id")
    .eq("id", answerRow.submission_id)
    .maybeSingle();
  if (submission.error) {
    throw submission.error;
  }
  if (!submission.data) {
    return { ok: false, reason: "not_found" };
  }
  const submissionRow = submission.data as SubmissionRow;

  if (caller.role === "student") {
    if (submissionRow.student_id !== caller.id) {
      return { ok: false, reason: "forbidden" };
    }
  } else {
    if (submissionRow.teacher_id !== caller.id) {
      return { ok: false, reason: "forbidden" };
    }
    if (!(await teacherHasActivePlan(caller.id))) {
      return { ok: false, reason: "forbidden" };
    }
  }

  const question = await service
    .from("assignment_questions")
    .select("question_number")
    .eq("id", answerRow.assignment_question_id)
    .maybeSingle();
  if (question.error) {
    throw question.error;
  }
  if (!question.data?.question_number) {
    return { ok: false, reason: "not_found" };
  }
  const questionNumber = String(question.data.question_number);

  const delivery = await service
    .from("assignment_deliveries")
    .select("status, questions_snapshot")
    .eq("id", submissionRow.assignment_delivery_id)
    .maybeSingle();
  if (delivery.error) {
    throw delivery.error;
  }
  if (!delivery.data) {
    return { ok: false, reason: "not_found" };
  }
  if (caller.role === "student" && delivery.data.status === "cancelled") {
    return { ok: false, reason: "not_found" };
  }

  const { questions } = normalizeQuestionsSnapshot(delivery.data.questions_snapshot);
  const snapshotQuestion = questions.find(
    (entry) => String(entry.question_number) === questionNumber,
  );
  if (
    !snapshotQuestion ||
    !snapshotQuestion.question_pdf_path
  ) {
    return { ok: false, reason: "not_found" };
  }

  const signedUrl = await createQuestionPdfSignedUrlFromPath(
    snapshotQuestion.question_pdf_path,
    QUESTION_PDF_READ_URL_TTL_SECONDS,
  );
  if (!signedUrl) {
    return { ok: false, reason: "storage_failed" };
  }

  return {
    ok: true,
    signedUrl,
    expiresInSeconds: QUESTION_PDF_READ_URL_TTL_SECONDS,
  };
}
