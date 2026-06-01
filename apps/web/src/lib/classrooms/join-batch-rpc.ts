import type { Database } from "@bujhchi/db";
import type { PostgrestError, SupabaseClient } from "@supabase/supabase-js";

type Client = SupabaseClient<Database>;

export type StudentJoinBatchRow = {
  outcome: string;
  enrollment_id: string | null;
  batch_name: string | null;
  teacher_name: string | null;
  status: string | null;
};

export async function callStudentJoinBatchByCode(
  client: Client,
  joinCode: string,
): Promise<{ data: StudentJoinBatchRow[] | null; error: PostgrestError | null }> {
  const result = await (client as SupabaseClient).rpc("student_join_batch_by_code", {
    p_join_code: joinCode,
  });

  return result as {
    data: StudentJoinBatchRow[] | null;
    error: PostgrestError | null;
  };
}
