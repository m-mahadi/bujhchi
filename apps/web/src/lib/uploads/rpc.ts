import type { Database } from "@bujhchi/db";
import type { SupabaseClient } from "@supabase/supabase-js";

type Client = SupabaseClient<Database>;

export async function callStudentInitiateAnswerUpload(
  client: Client,
  input: { submissionAnswerId: string; pageCount: number },
) {
  return client.rpc("student_initiate_answer_upload", {
    p_submission_answer_id: input.submissionAnswerId,
    p_page_count: input.pageCount,
  });
}

export async function callStudentFinalizeAnswerUpload(
  client: Client,
  input: { answerUploadId: string; pagesUploaded: number },
) {
  return client.rpc("student_finalize_answer_upload", {
    p_answer_upload_id: input.answerUploadId,
    p_pages_uploaded: input.pagesUploaded,
  });
}
