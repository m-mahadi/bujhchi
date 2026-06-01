import type { Database } from "@bujhchi/db";
import type { PostgrestError, SupabaseClient } from "@supabase/supabase-js";

type Client = SupabaseClient<Database>;

export type CreateAssignmentRow = {
  assignment_id: string;
  title: string;
  status: string;
};

export async function callTeacherCreateAssignment(
  client: Client,
  input: { title: string; subject: string; description?: string | null },
): Promise<{ data: CreateAssignmentRow[] | null; error: PostgrestError | null }> {
  const result = await (client as SupabaseClient).rpc("teacher_create_assignment", {
    p_title: input.title,
    p_subject: input.subject,
    p_description: input.description ?? null,
  });

  return result as {
    data: CreateAssignmentRow[] | null;
    error: PostgrestError | null;
  };
}
