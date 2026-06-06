"use server";

import type { Json } from "@bujhchi/db";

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
 * Beta path: the AI extraction service (Block 20 OCR) is not hosted yet, so we
 * move the assignment into the manual review editor by seeding one editable
 * starter question and flagging extraction "extracted". The teacher then enters
 * (or pastes) each question + mark scheme in the review screen, which already
 * supports add / edit / remove. When the extraction worker + Mistral key are
 * hosted, real extracted questions replace this seed.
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

  const seedDraft: Json = {
    questions: [
      {
        display_order: 1,
        question_number: "1",
        question_text: "",
        max_marks: 1,
        mark_scheme_text: "",
        context_page_numbers: [],
        context_regions: [],
      },
    ],
  } as unknown as Json;

  const service = createServiceSupabaseClient();
  const update = await service
    .from("assignments")
    .update({ extraction_status: "extracted", draft_extraction: seedDraft })
    .eq("id", assignmentId)
    .eq("teacher_id", teacher.data.id);

  if (update.error) {
    return { ok: false, message: "Could not open the question editor. Please retry." };
  }
  return { ok: true };
}
