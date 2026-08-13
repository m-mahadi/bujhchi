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

type LoadGradingJobContextRow = {
  actionable: boolean;
  question_number: string | null;
  question_text: string | null;
  question_max_marks: number | null;
  mark_scheme_text: string | null;
  slot_max_marks: number | null;
  teacher_id: string | null;
  student_id: string | null;
  batch_id: string | null;
  image_paths: { page_order: number; storage_path: string }[] | null;
};

type CompleteGradingJobRow = {
  outcome: string;
  run_status: string;
  pending_count: number;
  run_completed: boolean;
  assignment_delivery_id: string;
  teacher_id: string;
  completed_at: string | null;
  grade_results_written: number;
};

type DeadLetterGradingJobRow = {
  outcome: string;
  run_status: string;
  pending_count: number;
  run_completed: boolean;
  assignment_delivery_id: string;
  teacher_id: string;
  completed_at: string | null;
};

type LoadSelfPracticeGradingContextRow = {
  actionable: boolean;
  self_practice_session_id: string | null;
  self_practice_answer_id: string | null;
  student_id: string | null;
  question_number: string | null;
  question_text: string | null;
  question_max_marks: number | null;
  mark_scheme_text: string | null;
  image_paths: { page_order: number; storage_path: string }[] | null;
};

type CompleteSelfPracticeGradingJobRow = {
  outcome: string;
  answer_status: string;
  released: boolean;
};

type DeadLetterSelfPracticeGradingJobRow = {
  outcome: string;
  answer_status: string;
};

type LoadLiveGradingContextRow = {
  actionable: boolean;
  question_number: string | null;
  question_text: string | null;
  question_max_marks: number | null;
  mark_scheme_text: string | null;
  slot_max_marks: number | null;
  teacher_id: string | null;
  student_id: string | null;
  batch_id: string | null;
  assignment_delivery_id: string | null;
  image_paths: { page_order: number; storage_path: string }[] | null;
};

type CompleteLiveGradingRow = {
  outcome: string;
  grade_results_written: number;
};

type WorkerRpcClient = SupabaseClient<Database> & {
  rpc(
    fn: "load_live_grading_context",
    args: { p_answer_upload_id: string },
  ): Promise<{ data: LoadLiveGradingContextRow[] | null; error: { message: string; code?: string } | null }>;
  rpc(
    fn: "complete_live_grading",
    args: {
      p_answer_upload_id: string;
      p_outcome_type: string;
      p_marks_awarded: number;
      p_student_feedback: string;
      p_teacher_feedback: string;
      p_tags: Json;
      p_subpart_breakdown: Json;
      p_raw_model_output: Json;
      p_confidence_score: number | null;
      p_prompt_version: string;
      p_model_id: string;
      p_charge_credit: boolean;
    },
  ): Promise<{ data: CompleteLiveGradingRow[] | null; error: { message: string; code?: string } | null }>;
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
  rpc(
    fn: "load_grading_job_context",
    args: {
      p_run_id: string;
      p_answer_upload_id: string;
      p_submission_answer_id: string;
    },
  ): Promise<{ data: LoadGradingJobContextRow[] | null; error: { message: string; code?: string } | null }>;
  rpc(
    fn: "complete_grading_job",
    args: {
      p_run_id: string;
      p_answer_upload_id: string;
      p_submission_answer_id: string;
      p_outcome_type: string;
      p_marks_awarded: number;
      p_student_feedback: string;
      p_teacher_feedback: string;
      p_tags: Json;
      p_subpart_breakdown: Json;
      p_raw_model_output: Json;
      p_confidence_score: number | null;
      p_prompt_version: string;
      p_model_id: string;
      p_correlation_id?: string | null;
    },
  ): Promise<{ data: CompleteGradingJobRow[] | null; error: { message: string; code?: string } | null }>;
  rpc(
    fn: "dead_letter_grading_job",
    args: {
      p_run_id: string;
      p_answer_upload_id: string;
      p_submission_answer_id: string;
      p_reason?: string | null;
      p_correlation_id?: string | null;
    },
  ): Promise<{ data: DeadLetterGradingJobRow[] | null; error: { message: string; code?: string } | null }>;
  rpc(
    fn: "enqueue_run_completed_event",
    args: { p_message: Json },
  ): Promise<{ data: number | null; error: { message: string; code?: string } | null }>;
  rpc(
    fn: "enqueue_grading_job_dead_letter",
    args: { p_message: Json },
  ): Promise<{ data: number | null; error: { message: string; code?: string } | null }>;
  rpc(
    fn: "load_self_practice_grading_context",
    args: { p_answer_upload_id: string },
  ): Promise<{ data: LoadSelfPracticeGradingContextRow[] | null; error: { message: string; code?: string } | null }>;
  rpc(
    fn: "complete_self_practice_grading_job",
    args: {
      p_answer_upload_id: string;
      p_outcome_type: string;
      p_marks_awarded: number;
      p_student_feedback: string;
      p_teacher_feedback: string;
      p_tags: Json;
      p_subpart_breakdown: Json;
      p_raw_model_output: Json;
      p_confidence_score: number | null;
      p_prompt_version: string;
      p_model_id: string;
    },
  ): Promise<{ data: CompleteSelfPracticeGradingJobRow[] | null; error: { message: string; code?: string } | null }>;
  rpc(
    fn: "dead_letter_self_practice_grading_job",
    args: { p_answer_upload_id: string; p_reason?: string | null },
  ): Promise<{ data: DeadLetterSelfPracticeGradingJobRow[] | null; error: { message: string; code?: string } | null }>;
  rpc(
    fn: "enqueue_self_practice_grading_dead_letter",
    args: { p_message: Json },
  ): Promise<{ data: number | null; error: { message: string; code?: string } | null }>;
};

export function asWorkerRpcClient(client: SupabaseClient<Database>): WorkerRpcClient {
  return client as WorkerRpcClient;
}
