import type { SelfPracticeFileKind } from "@bujhchi/contracts";
import type { Database } from "@bujhchi/db";
import type { PostgrestError, SupabaseClient } from "@supabase/supabase-js";

type Client = SupabaseClient<Database>;

export type CreateSessionRow = {
  session_id: string;
  funding_type: "trial" | "paid_pack" | "admin_granted";
  papers_remaining_after: number | null;
  setup_status: "pending" | "setup_complete" | "setup_failed";
};

export type RecordMaterialRow = {
  session_id: string;
  file_kind: SelfPracticeFileKind;
  storage_path: string;
  status: "uploaded";
};

export type StartSetupRow = {
  session_id: string;
  setup_status: "pending" | "setup_complete" | "setup_failed";
  pgmq_msg_id: number;
};

type RpcResult<T> = { data: T[] | null; error: PostgrestError | null };

// Both create RPCs are service-role only (they touch the has_used_trial guard /
// pack rows), so the caller passes the service client + a JWT-verified studentId.
export async function callCreateTrialSession(
  client: Client,
  input: { studentId: string; subject: string; board: string; paperType: string },
): Promise<RpcResult<CreateSessionRow>> {
  const result = await (client as SupabaseClient).rpc("create_trial_self_practice_session", {
    p_student_id: input.studentId,
    p_subject: input.subject,
    p_board: input.board,
    p_paper_type: input.paperType,
  });
  return result as RpcResult<CreateSessionRow>;
}

export async function callCreatePaidSession(
  client: Client,
  input: { studentId: string; subject: string; board: string; paperType: string },
): Promise<RpcResult<CreateSessionRow>> {
  const result = await (client as SupabaseClient).rpc("create_paid_self_practice_session", {
    p_student_id: input.studentId,
    p_subject: input.subject,
    p_board: input.board,
    p_paper_type: input.paperType,
  });
  return result as RpcResult<CreateSessionRow>;
}

export async function callRecordSelfPracticeMaterial(
  client: Client,
  input: { sessionId: string; fileKind: SelfPracticeFileKind; storagePath: string },
): Promise<RpcResult<RecordMaterialRow>> {
  const result = await (client as SupabaseClient).rpc("student_record_self_practice_material", {
    p_session_id: input.sessionId,
    p_file_kind: input.fileKind,
    p_storage_path: input.storagePath,
  });
  return result as RpcResult<RecordMaterialRow>;
}

export async function callStartSelfPracticeSetup(
  client: Client,
  input: { sessionId: string },
): Promise<RpcResult<StartSetupRow>> {
  const result = await (client as SupabaseClient).rpc("student_start_self_practice_setup", {
    p_session_id: input.sessionId,
  });
  return result as RpcResult<StartSetupRow>;
}
