"use server";

import { revalidatePath } from "next/cache";

import { createServiceSupabaseClient } from "../../../lib/api/supabase";
import { requireSession } from "../../../lib/auth/require-session";

export type ArchiveAssignmentState = { ok: true } | { ok: false; message: string } | null;
export type DuplicateAssignmentState =
  | { ok: true; assignmentId: string; message: string }
  | { ok: false; message: string }
  | null;
export type DeliveryLifecycleState =
  | { ok: true; message: string }
  | { ok: false; message: string }
  | null;

type RpcError = { code?: string; message?: string };
type RpcClient = {
  rpc: (
    fn: string,
    args: Record<string, unknown>,
  ) => Promise<{ error: RpcError | null; data?: unknown }>;
};

function deliveryLifecycleMessage(error: RpcError): string {
  switch (error.code) {
    case "P0501":
      return "Delivery was not found.";
    case "P0502":
      return "Only open deliveries can be changed.";
    case "P0503":
      return "Choose a future deadline.";
    case "P0504":
      return "Only cancelled deliveries can be restored.";
    case "P0505":
      return "Choose a future deadline to restore this delivery.";
    case "42501":
      return "You do not have access to that delivery.";
    default:
      return "Could not update the delivery. Please retry.";
  }
}

function assignmentLifecycleMessage(error: RpcError): string {
  switch (error.code) {
    case "P0506":
      return "Assignment was not found.";
    case "42501":
      return "You do not have access to that assignment.";
    default:
      return "Could not duplicate the assignment. Please retry.";
  }
}

function parseLocalDeadline(value: string, offsetValue: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!match) {
    return null;
  }

  const [, year, month, day, hour, minute] = match;
  const offsetMinutes = Number(offsetValue);
  if (!Number.isFinite(offsetMinutes)) {
    return null;
  }

  const utcMs =
    Date.UTC(
      Number(year),
      Number(month) - 1,
      Number(day),
      Number(hour),
      Number(minute),
    ) +
    offsetMinutes * 60_000;
  if (!Number.isFinite(utcMs)) {
    return null;
  }
  return new Date(utcMs).toISOString();
}

/**
 * Soft-deletes an assignment from the teacher's lists (status -> 'archived').
 * Existing deliveries are untouched — they run from frozen snapshots and keep
 * working for students; archiving only removes the source assignment from the
 * builder views.
 */
export async function archiveAssignmentAction(
  _prev: ArchiveAssignmentState,
  formData: FormData,
): Promise<ArchiveAssignmentState> {
  const { supabase, session } = await requireSession({ allow: ["teacher", "admin"] });

  const assignmentId = String(formData.get("assignment_id") ?? "");
  if (!assignmentId) {
    return { ok: false, message: "Missing assignment id." };
  }

  const teacher = await supabase
    .from("teachers")
    .select("id")
    .eq("auth_user_id", session.userId)
    .maybeSingle();
  if (teacher.error || !teacher.data?.id) {
    return { ok: false, message: "Could not resolve your teacher profile." };
  }

  const service = createServiceSupabaseClient();
  const update = await service
    .from("assignments")
    .update({ status: "archived" })
    .eq("id", assignmentId)
    .eq("teacher_id", teacher.data.id)
    .neq("status", "archived");
  if (update.error) {
    return { ok: false, message: "Could not delete the assignment. Please retry." };
  }

  revalidatePath("/teacher/assignments");
  revalidatePath("/teacher/home");
  return { ok: true };
}

/**
 * Soft-archives a delivery (hides it from the teacher's lists). Student
 * submissions, grades, and frozen snapshots are untouched — this only sets
 * archived_at so the delivery drops out of the home + assignments views.
 */
export async function archiveDeliveryAction(
  _prev: ArchiveAssignmentState,
  formData: FormData,
): Promise<ArchiveAssignmentState> {
  const { supabase, session } = await requireSession({ allow: ["teacher", "admin"] });

  const deliveryId = String(formData.get("delivery_id") ?? "");
  if (!deliveryId) {
    return { ok: false, message: "Missing delivery id." };
  }

  const teacher = await supabase
    .from("teachers")
    .select("id")
    .eq("auth_user_id", session.userId)
    .maybeSingle();
  if (teacher.error || !teacher.data?.id) {
    return { ok: false, message: "Could not resolve your teacher profile." };
  }

  const service = createServiceSupabaseClient();
  const update = await service
    .from("assignment_deliveries")
    .update({ archived_at: new Date().toISOString() })
    .eq("id", deliveryId)
    .eq("teacher_id", teacher.data.id)
    .is("archived_at", null);
  if (update.error) {
    return { ok: false, message: "Could not remove the delivery. Please retry." };
  }

  revalidatePath("/teacher/assignments");
  revalidatePath("/teacher/home");
  return { ok: true };
}

export async function cancelDeliveryAction(
  _prev: DeliveryLifecycleState,
  formData: FormData,
): Promise<DeliveryLifecycleState> {
  const { supabase } = await requireSession({ allow: ["teacher", "admin"] });

  const deliveryId = String(formData.get("delivery_id") ?? "");
  const batchId = String(formData.get("batch_id") ?? "");
  if (!deliveryId) {
    return { ok: false, message: "Missing delivery id." };
  }

  const rpc = await (supabase as unknown as RpcClient).rpc(
    "teacher_cancel_assignment_delivery",
    { p_delivery_id: deliveryId },
  );
  if (rpc.error) {
    return { ok: false, message: deliveryLifecycleMessage(rpc.error) };
  }

  revalidatePath("/teacher/assignments");
  revalidatePath("/teacher/home");
  if (batchId) {
    revalidatePath(`/teacher/batches/${batchId}`);
    revalidatePath(`/teacher/batches/${batchId}/progress`);
  }
  return { ok: true, message: "Delivery cancelled." };
}

export async function updateDeliveryDeadlineAction(
  _prev: DeliveryLifecycleState,
  formData: FormData,
): Promise<DeliveryLifecycleState> {
  const { supabase } = await requireSession({ allow: ["teacher", "admin"] });

  const deliveryId = String(formData.get("delivery_id") ?? "");
  const batchId = String(formData.get("batch_id") ?? "");
  const deadline = parseLocalDeadline(
    String(formData.get("deadline") ?? ""),
    String(formData.get("timezone_offset_minutes") ?? ""),
  );
  if (!deliveryId) {
    return { ok: false, message: "Missing delivery id." };
  }
  if (!deadline || Date.parse(deadline) <= Date.now()) {
    return { ok: false, message: "Choose a future deadline." };
  }

  const rpc = await (supabase as unknown as RpcClient).rpc(
    "teacher_update_delivery_deadline",
    { p_delivery_id: deliveryId, p_deadline: deadline },
  );
  if (rpc.error) {
    return { ok: false, message: deliveryLifecycleMessage(rpc.error) };
  }

  revalidatePath("/teacher/assignments");
  revalidatePath("/teacher/home");
  if (batchId) {
    revalidatePath(`/teacher/batches/${batchId}`);
    revalidatePath(`/teacher/batches/${batchId}/progress`);
  }
  return { ok: true, message: "Deadline updated." };
}

export async function restoreDeliveryAction(
  _prev: DeliveryLifecycleState,
  formData: FormData,
): Promise<DeliveryLifecycleState> {
  const { supabase } = await requireSession({ allow: ["teacher", "admin"] });

  const deliveryId = String(formData.get("delivery_id") ?? "");
  const batchId = String(formData.get("batch_id") ?? "");
  const rawDeadline = String(formData.get("deadline") ?? "");
  const deadline = rawDeadline
    ? parseLocalDeadline(rawDeadline, String(formData.get("timezone_offset_minutes") ?? ""))
    : null;
  if (!deliveryId) {
    return { ok: false, message: "Missing delivery id." };
  }
  if (rawDeadline && (!deadline || Date.parse(deadline) <= Date.now())) {
    return { ok: false, message: "Choose a future deadline." };
  }

  const rpc = await (supabase as unknown as RpcClient).rpc(
    "teacher_restore_assignment_delivery",
    { p_delivery_id: deliveryId, p_deadline: deadline },
  );
  if (rpc.error) {
    return { ok: false, message: deliveryLifecycleMessage(rpc.error) };
  }

  revalidatePath("/teacher/assignments");
  revalidatePath("/teacher/home");
  if (batchId) {
    revalidatePath(`/teacher/batches/${batchId}`);
    revalidatePath(`/teacher/batches/${batchId}/progress`);
  }
  return { ok: true, message: "Delivery restored." };
}

export async function duplicateAssignmentAction(
  _prev: DuplicateAssignmentState,
  formData: FormData,
): Promise<DuplicateAssignmentState> {
  const { supabase } = await requireSession({ allow: ["teacher", "admin"] });

  const assignmentId = String(formData.get("assignment_id") ?? "");
  if (!assignmentId) {
    return { ok: false, message: "Missing assignment id." };
  }

  const rpc = await (supabase as unknown as RpcClient).rpc(
    "teacher_duplicate_assignment",
    { p_assignment_id: assignmentId },
  );
  if (rpc.error) {
    return { ok: false, message: assignmentLifecycleMessage(rpc.error) };
  }

  const newAssignmentId = String(rpc.data ?? "");
  revalidatePath("/teacher/assignments");
  revalidatePath("/teacher/home");
  return { ok: true, assignmentId: newAssignmentId, message: "Assignment duplicated." };
}
