import type { Database } from "@bujhchi/db";
import type { PostgrestError, SupabaseClient } from "@supabase/supabase-js";

type Client = SupabaseClient<Database>;

export type RotateJoinCodeRow = {
  batch_id: string;
  join_code: string;
  join_code_rotated_at: string;
  rejected_enrollment_count: number;
};

export async function callTeacherRotateBatchJoinCode(
  client: Client,
  batchId: string,
): Promise<{ data: RotateJoinCodeRow[] | null; error: PostgrestError | null }> {
  const result = await (client as SupabaseClient).rpc("teacher_rotate_batch_join_code", {
    p_batch_id: batchId,
  });

  return result as {
    data: RotateJoinCodeRow[] | null;
    error: PostgrestError | null;
  };
}
