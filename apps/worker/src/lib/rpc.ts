import type { Database } from "@bujhchi/db";
import type { SupabaseClient } from "@supabase/supabase-js";

type BackfillRpcRow = {
  outcome: string;
  deliveries_considered: number;
  submissions_created: number;
  submissions_existing: number;
  answers_created: number;
};

type WorkerRpcClient = SupabaseClient<Database> & {
  rpc(
    fn: "backfill_enrollment_submissions",
    args: { p_enrollment_id: string },
  ): Promise<{ data: BackfillRpcRow[] | null; error: { message: string; code?: string } | null }>;
  rpc(
    fn: "delete_queue_message",
    args: { p_queue_name: string; p_msg_id: number },
  ): Promise<{ data: boolean | null; error: { message: string } | null }>;
};

export function asWorkerRpcClient(client: SupabaseClient<Database>): WorkerRpcClient {
  return client as WorkerRpcClient;
}
