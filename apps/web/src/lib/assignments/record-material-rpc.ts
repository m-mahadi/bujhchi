import type { AssignmentFileKind } from "@bujhchi/contracts";
import type { Database } from "@bujhchi/db";
import type { PostgrestError, SupabaseClient } from "@supabase/supabase-js";

type Client = SupabaseClient<Database>;

export type RecordAssignmentMaterialRow = {
  assignment_id: string;
  file_kind: AssignmentFileKind;
  storage_path: string;
  status: "uploaded";
};

export async function callTeacherRecordAssignmentMaterial(
  client: Client,
  input: {
    assignmentId: string;
    fileKind: AssignmentFileKind;
    storagePath: string;
  },
): Promise<{ data: RecordAssignmentMaterialRow[] | null; error: PostgrestError | null }> {
  const result = await (client as SupabaseClient).rpc("teacher_record_assignment_material", {
    p_assignment_id: input.assignmentId,
    p_file_kind: input.fileKind,
    p_storage_path: input.storagePath,
  });

  return result as {
    data: RecordAssignmentMaterialRow[] | null;
    error: PostgrestError | null;
  };
}
