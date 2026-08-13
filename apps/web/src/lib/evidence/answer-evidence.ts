import { createServiceSupabaseClient } from "../api/supabase";
import { teacherHasActivePlan } from "../assignments/assignment-ownership";
import { createEvidenceSignedUrls } from "./answer-images";

// Block 31 — teacher evidence viewer loader.
//
// For one submission answer (a Full Results cell): the uploaded answer images
// as short-lived signed URLs, the teacher-facing feedback, and the awarded
// marks. Service client + explicit `submission_answer.teacher_id` ownership.
// This is the teacher surface, so it reads `grade_results.teacher_feedback`
// (never exposed to students).

export type EvidenceImage = {
  page_order: number;
  signed_url: string;
};

export type AnswerEvidenceData = {
  answer_id: string;
  student_name: string;
  question_number: string;
  question_text: string;
  status: string;
  awarded_marks: number | null;
  max_marks: number;
  teacher_feedback: string | null;
  tags: string[];
  images: EvidenceImage[];
};

export type AnswerEvidenceResult =
  | { status: "ok"; data: AnswerEvidenceData }
  | { status: "not_found" }
  | { status: "forbidden" };

export async function loadAnswerEvidence(
  teacherId: string,
  answerId: string,
): Promise<AnswerEvidenceResult> {
  const service = createServiceSupabaseClient();

  const answer = await service
    .from("submission_answers")
    .select("id, teacher_id, student_id, assignment_question_id, status, awarded_marks, max_marks")
    .eq("id", answerId)
    .maybeSingle();
  if (answer.error) {
    throw answer.error;
  }
  if (!answer.data) {
    return { status: "not_found" };
  }
  if (answer.data.teacher_id !== teacherId) {
    return { status: "forbidden" };
  }
  if (!(await teacherHasActivePlan(teacherId))) {
    return { status: "forbidden" };
  }

  const [student, question, upload] = await Promise.all([
    service.from("students").select("full_name").eq("id", answer.data.student_id).maybeSingle(),
    service
      .from("assignment_questions")
      .select("question_number, question_text")
      .eq("id", answer.data.assignment_question_id)
      .maybeSingle(),
    service
      .from("answer_uploads")
      .select("id")
      .eq("submission_answer_id", answerId)
      .eq("is_current", true)
      .maybeSingle(),
  ]);
  if (student.error) throw student.error;
  if (question.error) throw question.error;
  if (upload.error) throw upload.error;

  let teacherFeedback: string | null = null;
  let tags: string[] = [];
  const images: EvidenceImage[] = [];

  if (upload.data?.id) {
    const [imageRows, grade] = await Promise.all([
      service
        .from("answer_upload_images")
        .select("storage_path, page_order")
        .eq("answer_upload_id", upload.data.id)
        .order("page_order", { ascending: true }),
      service
        .from("grade_results")
        .select("teacher_feedback, tags")
        .eq("answer_upload_id", upload.data.id)
        .maybeSingle(),
    ]);
    if (imageRows.error) throw imageRows.error;
    if (grade.error) throw grade.error;

    const rows = imageRows.data ?? [];
    const signedByPath = await createEvidenceSignedUrls(rows.map((row) => row.storage_path));
    for (const row of rows) {
      const signedUrl = signedByPath.get(row.storage_path);
      if (signedUrl) {
        images.push({ page_order: row.page_order, signed_url: signedUrl });
      }
    }

    if (grade.data) {
      teacherFeedback = grade.data.teacher_feedback;
      tags = Array.isArray(grade.data.tags)
        ? (grade.data.tags as unknown[]).filter((tag): tag is string => typeof tag === "string")
        : [];
    }
  }

  return {
    status: "ok",
    data: {
      answer_id: answer.data.id,
      student_name: student.data?.full_name ?? "Unknown student",
      question_number: question.data ? String(question.data.question_number) : "",
      question_text: question.data?.question_text ?? "",
      status: answer.data.status,
      awarded_marks: answer.data.awarded_marks,
      max_marks: answer.data.max_marks,
      teacher_feedback: teacherFeedback,
      tags,
      images,
    },
  };
}
