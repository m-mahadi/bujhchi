import type { Database } from "@bujhchi/db";
import type { PostgrestError, SupabaseClient } from "@supabase/supabase-js";

type Client = SupabaseClient<Database>;

export type TeacherRespondEnrollmentRow = {
  enrollment_id: string;
  status: string;
  student_name: string;
};

export async function callTeacherRespondToEnrollment(
  client: Client,
  enrollmentId: string,
  action: "accept" | "reject",
): Promise<{ data: TeacherRespondEnrollmentRow[] | null; error: PostgrestError | null }> {
  const result = await (client as SupabaseClient).rpc("teacher_respond_to_enrollment", {
    p_enrollment_id: enrollmentId,
    p_action: action,
  });

  return result as {
    data: TeacherRespondEnrollmentRow[] | null;
    error: PostgrestError | null;
  };
}
