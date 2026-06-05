import type { Database } from "@bujhchi/db";
import type { PostgrestError, SupabaseClient } from "@supabase/supabase-js";

type Client = SupabaseClient<Database>;
type RpcResult<T> = { data: T[] | null; error: PostgrestError | null };

export type InitiateSelfPracticeAnswerRow = {
  self_practice_answer_id: string;
  answer_upload_id: string;
  answer_upload_image_id: string;
  page_order: number;
  storage_path: string;
};

export type FinalizeSelfPracticeAnswerRow = {
  answer_upload_id: string;
  status: string;
};

export async function callInitiateSelfPracticeAnswerUpload(
  client: Client,
  input: { sessionId: string; questionNumber: string; pageCount: number },
): Promise<RpcResult<InitiateSelfPracticeAnswerRow>> {
  const result = await (client as SupabaseClient).rpc(
    "student_initiate_self_practice_answer_upload",
    {
      p_session_id: input.sessionId,
      p_question_number: input.questionNumber,
      p_page_count: input.pageCount,
    },
  );
  return result as RpcResult<InitiateSelfPracticeAnswerRow>;
}

export async function callFinalizeSelfPracticeAnswerUpload(
  client: Client,
  input: { answerUploadId: string; pagesUploaded: number },
): Promise<RpcResult<FinalizeSelfPracticeAnswerRow>> {
  const result = await (client as SupabaseClient).rpc(
    "student_finalize_self_practice_answer_upload",
    {
      p_answer_upload_id: input.answerUploadId,
      p_pages_uploaded: input.pagesUploaded,
    },
  );
  return result as RpcResult<FinalizeSelfPracticeAnswerRow>;
}
