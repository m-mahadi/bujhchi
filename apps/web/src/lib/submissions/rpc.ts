import type { Database } from "@bujhchi/db";
import type { SupabaseClient } from "@supabase/supabase-js";

type Client = SupabaseClient<Database>;

export async function callStudentSubmitSubmission(client: Client, submissionId: string) {
  return client.rpc("student_submit_submission", { p_submission_id: submissionId });
}

export async function callStudentReopenSubmission(client: Client, submissionId: string) {
  return client.rpc("student_reopen_submission", { p_submission_id: submissionId });
}
