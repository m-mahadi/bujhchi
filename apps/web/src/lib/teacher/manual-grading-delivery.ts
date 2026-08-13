import type { AnswerAnnotation } from "@bujhchi/contracts";

import { createServiceSupabaseClient } from "../api/supabase";
import { teacherHasActivePlan } from "../assignments/assignment-ownership";

export type ManualRubricItem = { id: string; label: string; mark_code: string | null; points: number; seq: number };
export type ManualGradingAnswer = {
  id: string;
  question_id: string;
  student_name: string;
  status: string;
  awarded_marks: number | null;
  max_marks: number;
  point_adjustment: number;
  teacher_comment: string;
  applied_rubric_item_ids: string[];
  image_ids: string[];
  annotations: AnswerAnnotation[];
  scan_split_id: string | null;
  scan_page_number: number | null;
  mcq_responses: Array<{ item_number: number; selected_choice: string | null; is_correct: boolean }>;
  online_response_text: string | null;
  suggestion: null | {
    status: string;
    suggested_rubric_item_ids: string[];
    suggested_marks: number;
    teacher_feedback: string;
    group_id: string | null;
  };
};
export type ManualAnswerGroup = { id: string; name: string; member_answer_ids: string[] };
export type ManualGradingQuestion = {
  id: string;
  number: string;
  text: string;
  response_type: string;
  max_marks: number;
  rubric_items: ManualRubricItem[];
  answers: ManualGradingAnswer[];
  groups: ManualAnswerGroup[];
  mcq_key: Array<{ item_number: number; correct_choice: string; points: number }>;
};
export type ManualGradingDelivery = { id: string; title: string; grading_mode: string; grades_published_at: string | null; questions: ManualGradingQuestion[] };

export async function loadManualGradingDelivery(deliveryId: string, teacherId: string): Promise<
  | { status: "ok"; data: ManualGradingDelivery }
  | { status: "not_found" | "forbidden" }
> {
  const db = createServiceSupabaseClient();
  const delivery = await db.from("assignment_deliveries").select("id, assignment_id, teacher_id, grades_published_at").eq("id", deliveryId).maybeSingle();
  if (delivery.error) throw delivery.error;
  if (!delivery.data) return { status: "not_found" };
  if (delivery.data.teacher_id !== teacherId || !(await teacherHasActivePlan(teacherId))) return { status: "forbidden" };

  const [assignment, questionRows, submissionRows] = await Promise.all([
    db.from("assignments").select("title, grading_mode").eq("id", delivery.data.assignment_id).single(),
    db.from("assignment_questions").select("id, question_number, question_text, max_marks, display_order, response_type").eq("assignment_id", delivery.data.assignment_id).eq("is_selected", true).order("display_order"),
    db.from("submissions").select("id, student_id").eq("assignment_delivery_id", deliveryId),
  ]);
  if (assignment.error) throw assignment.error;
  if (questionRows.error) throw questionRows.error;
  if (submissionRows.error) throw submissionRows.error;

  const questions = questionRows.data ?? [];
  const submissions = submissionRows.data ?? [];
  const questionIds = questions.map((q) => q.id);
  const submissionIds = submissions.map((s) => s.id);
  const studentIds = submissions.map((s) => s.student_id);
  const [rubrics, answers, students] = await Promise.all([
    questionIds.length ? db.from("assignment_question_rubric_items").select("id, assignment_question_id, label, mark_code, points, seq").in("assignment_question_id", questionIds).order("seq") : Promise.resolve({ data: [], error: null }),
    submissionIds.length ? db.from("submission_answers").select("id, submission_id, assignment_question_id, status, awarded_marks, max_marks, point_adjustment, teacher_comment, teacher_annotations, online_response").in("submission_id", submissionIds) : Promise.resolve({ data: [], error: null }),
    studentIds.length ? db.from("students").select("id, full_name").in("id", studentIds) : Promise.resolve({ data: [], error: null }),
  ]);
  if (rubrics.error) throw rubrics.error;
  if (answers.error) throw answers.error;
  if (students.error) throw students.error;

  const answerRows = answers.data ?? [];
  const answerIds = answerRows.map((a) => a.id);
  const [marks, uploads, suggestions, groups, scanSplits, scanRegions, mcqKeys] = await Promise.all([
    answerIds.length ? db.from("submission_answer_rubric_marks").select("submission_answer_id, rubric_item_id").in("submission_answer_id", answerIds) : Promise.resolve({ data: [], error: null }),
    answerIds.length ? db.from("answer_uploads").select("id, submission_answer_id").in("submission_answer_id", answerIds).eq("is_current", true) : Promise.resolve({ data: [], error: null }),
    answerIds.length ? db.from("submission_answer_grading_suggestions").select("submission_answer_id, group_id, suggested_rubric_item_ids, suggested_marks, teacher_feedback, status").in("submission_answer_id", answerIds) : Promise.resolve({ data: [], error: null }),
    questionIds.length ? db.from("grading_answer_groups").select("id, assignment_question_id, name").in("assignment_question_id", questionIds) : Promise.resolve({ data: [], error: null }),
    submissionIds.length ? db.from("grading_scan_batch_splits").select("id, submission_id, created_at").in("submission_id", submissionIds).order("created_at", { ascending: false }) : Promise.resolve({ data: [], error: null }),
    db.from("assignment_scan_regions").select("assignment_question_id, page_number").eq("assignment_id", delivery.data.assignment_id).eq("kind", "question"),
    questionIds.length ? db.from("assignment_question_mcq_keys").select("id, assignment_question_id, item_number, correct_choice, points").in("assignment_question_id", questionIds).order("item_number") : Promise.resolve({ data: [], error: null }),
  ]);
  if (marks.error) throw marks.error;
  if (uploads.error) throw uploads.error;
  if (suggestions.error) throw suggestions.error;
  if (groups.error) throw groups.error;
  if (scanSplits.error) throw scanSplits.error;
  if (scanRegions.error) throw scanRegions.error;
  if (mcqKeys.error) throw mcqKeys.error;
  const groupIds = (groups.data ?? []).map((group) => group.id);
  const members = groupIds.length ? await db.from("grading_answer_group_members").select("group_id, submission_answer_id").in("group_id", groupIds) : { data: [], error: null };
  if (members.error) throw members.error;
  const mcqResponses = answerIds.length ? await db.from("submission_answer_mcq_responses").select("submission_answer_id, mcq_key_id, selected_choice, is_correct").in("submission_answer_id", answerIds) : { data: [], error: null };
  if (mcqResponses.error) throw mcqResponses.error;
  const uploadIds = (uploads.data ?? []).map((u) => u.id);
  const images = uploadIds.length
    ? await db.from("answer_upload_images").select("id, answer_upload_id, page_order").in("answer_upload_id", uploadIds).order("page_order")
    : { data: [], error: null };
  if (images.error) throw images.error;

  const nameBySubmission = new Map(submissions.map((s) => [s.id, (students.data ?? []).find((x) => x.id === s.student_id)?.full_name ?? "Unknown student"]));
  const uploadByAnswer = new Map((uploads.data ?? []).map((u) => [u.submission_answer_id, u.id]));
  const scanBySubmission = new Map<string, string>();
  for (const split of scanSplits.data ?? []) if (!scanBySubmission.has(split.submission_id)) scanBySubmission.set(split.submission_id, split.id);
  const pageByQuestion = new Map((scanRegions.data ?? []).map((region) => [region.assignment_question_id, region.page_number]));
  return {
    status: "ok",
    data: {
      id: deliveryId,
      title: assignment.data.title,
      grading_mode: assignment.data.grading_mode,
      grades_published_at: delivery.data.grades_published_at,
      questions: questions.map((q) => ({
        id: q.id,
        number: String(q.question_number),
        text: q.question_text ?? "",
        response_type: q.response_type,
        max_marks: q.max_marks,
        rubric_items: (rubrics.data ?? []).filter((r) => r.assignment_question_id === q.id).map((r) => ({ id: r.id, label: r.label, mark_code: r.mark_code, points: r.points, seq: r.seq })),
        groups: (groups.data ?? []).filter((group) => group.assignment_question_id === q.id).map((group) => ({
          id: group.id,
          name: group.name,
          member_answer_ids: (members.data ?? []).filter((member) => member.group_id === group.id).map((member) => member.submission_answer_id),
        })),
        mcq_key: (mcqKeys.data ?? []).filter((item) => item.assignment_question_id === q.id).map((item) => ({ item_number: item.item_number, correct_choice: item.correct_choice, points: item.points })),
        answers: answerRows.filter((a) => a.assignment_question_id === q.id).map((a) => {
          const uploadId = uploadByAnswer.get(a.id);
          return {
            id: a.id,
            question_id: q.id,
            student_name: nameBySubmission.get(a.submission_id) ?? "Unknown student",
            status: a.status,
            awarded_marks: a.awarded_marks,
            max_marks: a.max_marks,
            point_adjustment: a.point_adjustment,
            teacher_comment: a.teacher_comment ?? "",
            applied_rubric_item_ids: (marks.data ?? []).filter((m) => m.submission_answer_id === a.id).map((m) => m.rubric_item_id),
            image_ids: uploadId ? (images.data ?? []).filter((i) => i.answer_upload_id === uploadId).map((i) => i.id) : [],
            annotations: (Array.isArray(a.teacher_annotations) ? a.teacher_annotations : []) as AnswerAnnotation[],
            scan_split_id: scanBySubmission.get(a.submission_id) ?? null,
            scan_page_number: pageByQuestion.get(q.id) ?? null,
            mcq_responses: (mcqResponses.data ?? []).filter((response) => response.submission_answer_id === a.id).map((response) => ({ item_number: (mcqKeys.data ?? []).find((item) => item.id === response.mcq_key_id)?.item_number ?? 0, selected_choice: response.selected_choice, is_correct: response.is_correct })).filter((response) => response.item_number > 0),
            online_response_text: a.online_response && typeof a.online_response === "object" && !Array.isArray(a.online_response) && "text" in a.online_response ? String(a.online_response.text) : null,
            suggestion: (() => {
              const suggestion = (suggestions.data ?? []).find((item) => item.submission_answer_id === a.id);
              return suggestion ? {
                status: suggestion.status,
                suggested_rubric_item_ids: suggestion.suggested_rubric_item_ids,
                suggested_marks: suggestion.suggested_marks,
                teacher_feedback: suggestion.teacher_feedback,
                group_id: suggestion.group_id,
              } : null;
            })(),
          };
        }).sort((a, b) => a.student_name.localeCompare(b.student_name)),
      })),
    },
  };
}
