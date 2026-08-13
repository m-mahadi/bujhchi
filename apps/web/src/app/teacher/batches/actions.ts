"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";

import { createServiceSupabaseClient } from "../../../lib/api/supabase";
import { requireSession } from "../../../lib/auth/require-session";

export type ArchiveBatchState = { ok: false; message: string } | null;

/**
 * Archives a finished batch (status -> 'archived'). It disappears from the
 * home sidebar and the deliver picker; existing deliveries, results, and
 * diagnosis stay readable through their own pages.
 */
export async function archiveBatchAction(
  _prev: ArchiveBatchState,
  formData: FormData,
): Promise<ArchiveBatchState> {
  const { supabase, session } = await requireSession({ allow: ["teacher", "admin"] });

  const batchId = String(formData.get("batch_id") ?? "");
  if (!batchId) {
    return { ok: false, message: "Missing batch id." };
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
    .from("batches")
    .update({ status: "archived" })
    .eq("id", batchId)
    .eq("teacher_id", teacher.data.id)
    .eq("status", "active");
  if (update.error) {
    return { ok: false, message: "Could not archive the batch. Please retry." };
  }

  revalidatePath("/teacher/home");
  redirect("/teacher/home");
}
