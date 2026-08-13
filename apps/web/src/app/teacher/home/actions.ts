"use server";

import { revalidatePath } from "next/cache";

import { parseCreateBatchRequest } from "@bujhchi/contracts";

import { requireSession } from "../../../lib/auth/require-session";
import { createBatchRow } from "../../../lib/classrooms/batches";

export type CreateBatchActionState =
  | { ok: true; joinCode: string; batchName: string }
  | { ok: false; message: string };

export async function createBatchAction(
  _prev: CreateBatchActionState | null,
  formData: FormData,
): Promise<CreateBatchActionState> {
  const { supabase, session } = await requireSession({ allow: ["teacher", "admin"] });

  const parsed = parseCreateBatchRequest({
    name: formData.get("name"),
    subject: formData.get("subject"),
    description: formData.get("description") || undefined,
  });

  if (!parsed.success) {
    return { ok: false, message: "Enter a batch name and subject." };
  }

  const teacher = await supabase
    .from("teachers")
    .select("id")
    .eq("auth_user_id", session.userId)
    .maybeSingle();

  if (teacher.error || !teacher.data?.id) {
    return { ok: false, message: "Your teacher profile could not be loaded." };
  }

  const created = await createBatchRow(supabase, teacher.data.id, parsed.data);
  if (!created.ok) {
    return { ok: false, message: created.message };
  }

  revalidatePath("/teacher/home");
  return {
    ok: true,
    joinCode: created.batch.join_code,
    batchName: created.batch.name,
  };
}
