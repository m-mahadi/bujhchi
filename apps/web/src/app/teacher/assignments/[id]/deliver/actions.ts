"use server";

import { revalidatePath } from "next/cache";

import { requireSession } from "../../../../../lib/auth/require-session";
import { callTeacherDeliverAssignment } from "../../../../../lib/assignments/deliver-rpc";

export type DeliverActionState =
  | { ok: true; deliveryId: string; submissionsCreated: number }
  | { ok: false; message: string }
  | null;

export async function deliverAssignmentAction(
  _prev: DeliverActionState,
  formData: FormData,
): Promise<DeliverActionState> {
  const { supabase } = await requireSession({ allow: ["teacher", "admin"] });

  const assignmentId = String(formData.get("assignment_id") ?? "");
  const batchId = String(formData.get("batch_id") ?? "");
  const deadlineLocal = String(formData.get("deadline") ?? "");

  if (!assignmentId || !batchId || !deadlineLocal) {
    return { ok: false, message: "Pick a batch and a deadline." };
  }

  const parsed = new Date(deadlineLocal);
  if (!Number.isFinite(parsed.getTime())) {
    return { ok: false, message: "That deadline is not a valid date." };
  }
  if (parsed.getTime() <= Date.now()) {
    return { ok: false, message: "The deadline must be in the future." };
  }

  const rpc = await callTeacherDeliverAssignment(supabase, {
    assignmentId,
    batchId,
    deadline: parsed.toISOString(),
  });

  if (rpc.error || !rpc.data?.[0]?.delivery_id) {
    const msg = rpc.error?.message ?? "";
    if (/not active|not authorized|active plan/i.test(msg)) {
      return { ok: false, message: "Only teachers with an active plan can deliver assignments." };
    }
    if (/already exists/i.test(msg)) {
      return { ok: false, message: "This assignment has already been delivered to that batch." };
    }
    if (/not ready|not confirmed|ready/i.test(msg)) {
      return { ok: false, message: "Confirm the assignment's questions before delivering it." };
    }
    if (/batch/i.test(msg)) {
      return { ok: false, message: "That batch is not available. Pick another." };
    }
    return { ok: false, message: "Could not deliver the assignment. Please retry." };
  }

  revalidatePath("/teacher/home");
  return {
    ok: true,
    deliveryId: rpc.data[0].delivery_id,
    submissionsCreated: rpc.data[0].submissions_created,
  };
}
