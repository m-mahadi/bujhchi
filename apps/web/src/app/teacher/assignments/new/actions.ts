"use server";

import { requireSession } from "../../../../lib/auth/require-session";
import { callTeacherCreateAssignment } from "../../../../lib/assignments/create-assignment-rpc";
import { callTeacherRecordAssignmentMaterial } from "../../../../lib/assignments/record-material-rpc";
import {
  buildAssignmentMaterialStoragePath,
  createAssignmentMaterialSignedUploadUrl,
} from "../../../../lib/assignments/storage";
import { createServiceSupabaseClient } from "../../../../lib/api/supabase";

export type CreateAssignmentResult =
  | { ok: true; assignmentId: string }
  | { ok: false; message: string };

export async function createAssignment(input: {
  title: string;
  subject: string;
}): Promise<CreateAssignmentResult> {
  const { supabase } = await requireSession({ allow: ["teacher", "admin"] });

  const title = input.title.trim();
  const subject = input.subject.trim();
  if (!title || !subject) {
    return { ok: false, message: "Enter a title and subject." };
  }

  const rpc = await callTeacherCreateAssignment(supabase, { title, subject });
  if (rpc.error || !rpc.data?.[0]?.assignment_id) {
    if (rpc.error && /not authorized|active plan/i.test(rpc.error.message)) {
      return { ok: false, message: "Only teachers with an active plan can create assignments." };
    }
    return { ok: false, message: "Could not create the assignment. Please retry." };
  }
  return { ok: true, assignmentId: rpc.data[0].assignment_id };
}

export type PrepareUploadResult =
  | { ok: true; bucket: string; path: string; token: string }
  | { ok: false; message: string };

export async function prepareMaterialUpload(
  assignmentId: string,
  fileKind: "question_paper" | "mark_scheme",
): Promise<PrepareUploadResult> {
  const { supabase, session } = await requireSession({ allow: ["teacher", "admin"] });

  const teacher = await supabase
    .from("teachers")
    .select("id")
    .eq("auth_user_id", session.userId)
    .maybeSingle();
  if (teacher.error || !teacher.data?.id) {
    return { ok: false, message: "Your teacher profile could not be loaded." };
  }

  const storagePath = buildAssignmentMaterialStoragePath({
    teacherId: teacher.data.id,
    assignmentId,
    fileKind,
  });

  const record = await callTeacherRecordAssignmentMaterial(supabase, {
    assignmentId,
    fileKind,
    storagePath,
  });
  if (record.error || !record.data?.[0]?.storage_path) {
    return { ok: false, message: "Could not prepare the upload. Please retry." };
  }

  const signed = await createAssignmentMaterialSignedUploadUrl({
    fileKind,
    storagePath: record.data[0].storage_path,
  });
  if (!signed.ok) {
    return { ok: false, message: "Could not prepare the upload URL. Please retry." };
  }

  return { ok: true, bucket: signed.bucket, path: signed.path, token: signed.token };
}

export type MarkReadyResult = { ok: true } | { ok: false; message: string };

/**
 * Hands the assignment to the async extraction worker: requires both materials
 * uploaded, then flips `extraction_status` to "extracting". The worker
 * (apps/worker assignment-extraction stage) OCRs the QP + MS via Gemini, writes
 * `draft_extraction`, and sets "extracted" — at which point the review screen
 * shows the real questions. The review page already renders a "not ready yet"
 * state while status is "extracting".
 */
export async function markAssignmentReadyForReview(assignmentId: string): Promise<MarkReadyResult> {
  const { supabase, session } = await requireSession({ allow: ["teacher", "admin"] });

  const teacher = await supabase
    .from("teachers")
    .select("id")
    .eq("auth_user_id", session.userId)
    .maybeSingle();
  if (teacher.error || !teacher.data?.id) {
    return { ok: false, message: "Your teacher profile could not be loaded." };
  }

  const service = createServiceSupabaseClient();

  const assignment = await service
    .from("assignments")
    .select("qp_storage_path, ms_storage_path")
    .eq("id", assignmentId)
    .eq("teacher_id", teacher.data.id)
    .maybeSingle();
  if (assignment.error || !assignment.data) {
    return { ok: false, message: "Could not load this assignment. Please retry." };
  }
  if (!assignment.data.qp_storage_path || !assignment.data.ms_storage_path) {
    return {
      ok: false,
      message: "Upload both the question paper and the mark scheme before starting extraction.",
    };
  }

  const update = await service
    .from("assignments")
    .update({ extraction_status: "extracting", draft_extraction: null })
    .eq("id", assignmentId)
    .eq("teacher_id", teacher.data.id);

  if (update.error) {
    return { ok: false, message: "Could not start question extraction. Please retry." };
  }
  return { ok: true };
}
