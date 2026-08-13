import type { SupabaseClient } from "@supabase/supabase-js";

import { callTeacherCreateAssignment } from "../assignments/create-assignment-rpc";
import { createServiceSupabaseClient } from "../api/supabase";
import { getQuestionsFull } from "./question-bank";

export type CreateQuestionBankAssignmentErrorCode =
  | "missing_selection"
  | "topic_not_found"
  | "question_not_found"
  | "mark_scheme_missing"
  | "active_plan_required"
  | "create_failed"
  | "prepare_failed"
  | "confirm_failed"
  | "freeze_failed"
  | "usage_failed";

export type CreateQuestionBankAssignmentResult =
  | { ok: true; assignmentId: string }
  | { ok: false; code: CreateQuestionBankAssignmentErrorCode; message: string };

export async function createQuestionBankAssignmentFromBank(input: {
  supabase: SupabaseClient<any>;
  teacherId: string;
  title?: string;
  subject?: string;
  topicId: string;
  questionIds: string[];
}): Promise<CreateQuestionBankAssignmentResult> {
  const topicId = input.topicId.trim();
  const questionIds = [...new Set(input.questionIds.filter(Boolean))];
  if (!topicId || questionIds.length === 0) {
    return { ok: false, code: "missing_selection", message: "Generate at least one question first." };
  }

  const service = createServiceSupabaseClient() as unknown as SupabaseClient<any>;
  const topicResult = await service
    .from("question_bank_topics")
    .select("id, subject, topic_name")
    .eq("id", topicId)
    .eq("status", "active")
    .maybeSingle();
  if (topicResult.error || !topicResult.data) {
    return { ok: false, code: "topic_not_found", message: "That topic is no longer available." };
  }

  const bankQuestions = await getQuestionsFull(questionIds);
  if (bankQuestions.length !== questionIds.length) {
    return {
      ok: false,
      code: "question_not_found",
      message: "One or more selected questions are no longer available.",
    };
  }

  // Every selected question must belong to the named topic. The mobile/web UI
  // always selects from one topic, but this stops a direct API caller from
  // materializing a topic-labeled assignment out of unrelated bank questions.
  if (bankQuestions.some((question) => question.topic_id !== topicId)) {
    return {
      ok: false,
      code: "question_not_found",
      message: "One or more selected questions do not belong to this topic.",
    };
  }

  const missingMarkScheme = bankQuestions.find((question) => !question.mark_scheme_text?.trim());
  if (missingMarkScheme) {
    return {
      ok: false,
      code: "mark_scheme_missing",
      message: "Every selected question needs a mark scheme before it can become an assignment.",
    };
  }

  const title = input.title?.trim() || topicResult.data.topic_name + " practice";
  const subject = topicResult.data.subject ?? input.subject?.trim() ?? "Assignment";
  const created = await callTeacherCreateAssignment(input.supabase, { title, subject });
  const assignmentId = created.data?.[0]?.assignment_id;
  if (created.error || !assignmentId) {
    if (created.error && /not authorized|active plan/i.test(created.error.message)) {
      return {
        ok: false,
        code: "active_plan_required",
        message: "Only teachers with an active plan can create assignments.",
      };
    }
    return { ok: false, code: "create_failed", message: "Could not create the assignment. Please retry." };
  }

  const extractionReady = await service
    .from("assignments")
    .update({ extraction_status: "extracted", draft_extraction: null })
    .eq("id", assignmentId)
    .eq("teacher_id", input.teacherId);
  if (extractionReady.error) {
    return { ok: false, code: "prepare_failed", message: "Could not prepare the assignment for confirmation." };
  }

  const confirmPayload = bankQuestions.map((question, index) => ({
    question_number: String(index + 1),
    question_text: question.question_text,
    mark_scheme_text: question.mark_scheme_text ?? "",
    max_marks: question.max_marks ?? 1,
    is_selected: true,
  }));

  const confirm = await input.supabase.rpc("teacher_confirm_assignment_questions", {
    p_assignment_id: assignmentId,
    p_questions: confirmPayload,
  });
  if (confirm.error) {
    return { ok: false, code: "confirm_failed", message: "Could not confirm the selected bank questions." };
  }

  const assignmentQuestions = await service
    .from("assignment_questions")
    .select("id")
    .eq("assignment_id", assignmentId)
    .order("display_order", { ascending: true });
  const assignmentRows = assignmentQuestions.data ?? [];
  if (assignmentQuestions.error || assignmentRows.length !== bankQuestions.length) {
    return { ok: false, code: "freeze_failed", message: "Could not freeze the bank question render data." };
  }

  for (const [index, assignmentQuestion] of assignmentRows.entries()) {
    const bankQuestion = bankQuestions[index];
    if (!bankQuestion) {
      return { ok: false, code: "freeze_failed", message: "Could not freeze the bank question render data." };
    }

    const update = await service
      .from("assignment_questions")
      .update({
        question_context: {
          question_bank_question_id: bankQuestion.id,
          has_diagram: Boolean(bankQuestion.has_diagram),
          question_pdf_path: bankQuestion.question_storage_path,
        },
      })
      .eq("id", assignmentQuestion.id);

    if (update.error) {
      return { ok: false, code: "freeze_failed", message: "Could not freeze the bank question render data." };
    }
  }

  const usage = await service.rpc("record_teacher_question_usage", {
    p_teacher_id: input.teacherId,
    p_question_ids: questionIds,
  });
  if (usage.error) {
    return { ok: false, code: "usage_failed", message: "The assignment was created, but usage tracking failed." };
  }

  return { ok: true, assignmentId };
}
