import type { Database, Json } from "@bujhchi/db";
import type { SupabaseClient } from "@supabase/supabase-js";

type BackfillRpcRow = {
  outcome: string;
  deliveries_considered: number;
  submissions_created: number;
  submissions_existing: number;
  answers_created: number;
};

type StartBatchProcessingRunRow = {
  run_id: string;
  assignment_delivery_id: string;
  run_status: string;
  delivery_status: string;
  submitted_answer_count: number;
  required_credit_count: number;
  jobs_enqueued: number;
  created: boolean;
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
  rpc(
    fn: "start_batch_processing_run",
    args: {
      p_assignment_delivery_id: string;
      p_credit_outcome: string;
      p_correlation_id?: string | null;
      p_credit_spend_per_answer?: number;
      p_credit_lot_id?: string | null;
    },
  ): Promise<{ data: StartBatchProcessingRunRow[] | null; error: { message: string; code?: string } | null }>;
  rpc(
    fn: "enqueue_processing_worker_dead_letter",
    args: { p_message: Json },
  ): Promise<{ data: number | null; error: { message: string; code?: string } | null }>;
};

export function asWorkerRpcClient(client: SupabaseClient<Database>): WorkerRpcClient {
  return client as WorkerRpcClient;
}
