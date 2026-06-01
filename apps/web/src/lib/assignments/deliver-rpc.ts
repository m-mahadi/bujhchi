import type { Database } from "@bujhchi/db";
import type { PostgrestError, SupabaseClient } from "@supabase/supabase-js";

type Client = SupabaseClient<Database>;

export type DeliverAssignmentRow = {
  delivery_id: string;
  deadline: string;
  questions_snapshot: unknown;
  submissions_created: number;
};

export async function callTeacherDeliverAssignment(
  client: Client,
  input: { assignmentId: string; batchId: string; deadline: string },
): Promise<{ data: DeliverAssignmentRow[] | null; error: PostgrestError | null }> {
  const result = await (client as SupabaseClient).rpc("teacher_deliver_assignment", {
    p_assignment_id: input.assignmentId,
    p_batch_id: input.batchId,
    p_deadline: input.deadline,
  });

  return result as {
    data: DeliverAssignmentRow[] | null;
    error: PostgrestError | null;
  };
}
