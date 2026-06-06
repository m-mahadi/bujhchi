"use server";

import { revalidatePath } from "next/cache";

import { requireSession } from "../../../../lib/auth/require-session";
import { callTeacherRespondToEnrollment } from "../../../../lib/classrooms/respond-enrollment-rpc";
import { callTeacherRotateBatchJoinCode } from "../../../../lib/classrooms/rotate-join-code-rpc";

export type BatchActionState = { ok: true; message: string } | { ok: false; message: string } | null;

export async function respondEnrollmentAction(
  _prev: BatchActionState,
  formData: FormData,
): Promise<BatchActionState> {
  const { supabase } = await requireSession({ allow: ["teacher", "admin"] });
  const enrollmentId = String(formData.get("enrollment_id") ?? "");
  const action = String(formData.get("action") ?? "");
  const batchId = String(formData.get("batch_id") ?? "");

  if (!enrollmentId || (action !== "accept" && action !== "reject")) {
    return { ok: false, message: "Could not process that request." };
  }

  const rpc = await callTeacherRespondToEnrollment(supabase, enrollmentId, action);
  if (rpc.error) {
    return { ok: false, message: "Could not update that student. Please retry." };
  }

  const name = rpc.data?.[0]?.student_name ?? "Student";
  if (batchId) revalidatePath(`/teacher/batches/${batchId}`);
  return {
    ok: true,
    message: action === "accept" ? `${name} added to the batch.` : `${name}'s request was declined.`,
  };
}

export async function regenerateJoinCodeAction(
  _prev: BatchActionState,
  formData: FormData,
): Promise<BatchActionState> {
  const { supabase } = await requireSession({ allow: ["teacher", "admin"] });
  const batchId = String(formData.get("batch_id") ?? "");
  if (!batchId) {
    return { ok: false, message: "Could not rotate the join code." };
  }

  const rpc = await callTeacherRotateBatchJoinCode(supabase, batchId);
  if (rpc.error || !rpc.data?.[0]) {
    return { ok: false, message: "Could not rotate the join code. Please retry." };
  }

  revalidatePath(`/teacher/batches/${batchId}`);
  return { ok: true, message: `New join code: ${rpc.data[0].join_code}` };
}
