import type { Database } from "@bujhchi/db";
import type { PostgrestError, SupabaseClient } from "@supabase/supabase-js";

import type { ConfirmQuestionItem } from "@bujhchi/contracts";

type Client = SupabaseClient<Database>;

export type ConfirmAssignmentQuestionsRow = {
  assignment_id: string;
  status: string;
  extraction_status: string;
  total_max_marks: number;
  confirmed_question_count: number;
};

export async function callTeacherConfirmAssignmentQuestions(
  client: Client,
  input: {
    assignmentId: string;
    questions: ConfirmQuestionItem[];
    acknowledgePaperMismatch?: boolean;
  },
): Promise<{ data: ConfirmAssignmentQuestionsRow[] | null; error: PostgrestError | null }> {
  const payload = input.questions.map((question) => ({
    question_number: question.question_number,
    question_text: question.question_text,
    max_marks: question.max_marks,
    mark_scheme_text: question.mark_scheme_text,
    is_selected: question.is_selected,
  }));

  const result = await (client as SupabaseClient).rpc("teacher_confirm_assignment_questions", {
    p_assignment_id: input.assignmentId,
    p_questions: payload,
    p_acknowledge_paper_mismatch: input.acknowledgePaperMismatch ?? false,
  });

  return result as {
    data: ConfirmAssignmentQuestionsRow[] | null;
    error: PostgrestError | null;
  };
}
