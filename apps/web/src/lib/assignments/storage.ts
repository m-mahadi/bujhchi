import { randomUUID } from "node:crypto";

import {
  bucketForAssignmentFileKind,
  kindDirectoryForAssignmentFileKind,
  type AssignmentFileKind,
} from "@bujhchi/contracts";

import { createServiceSupabaseClient } from "../api/supabase";

export function buildAssignmentMaterialStoragePath(input: {
  teacherId: string;
  assignmentId: string;
  fileKind: AssignmentFileKind;
  fileId?: string;
}): string {
  const fileId = input.fileId ?? randomUUID();
  const kindDir = kindDirectoryForAssignmentFileKind(input.fileKind);
  return `teachers/${input.teacherId}/assignments/${input.assignmentId}/${kindDir}/${fileId}.pdf`;
}

export async function createAssignmentMaterialSignedUploadUrl(input: {
  fileKind: AssignmentFileKind;
  storagePath: string;
}): Promise<
  | {
      ok: true;
      bucket: string;
      path: string;
      signedUrl: string;
      token: string;
    }
  | { ok: false; message: string }
> {
  const bucket = bucketForAssignmentFileKind(input.fileKind);
  const service = createServiceSupabaseClient();
  const result = await service.storage.from(bucket).createSignedUploadUrl(input.storagePath);

  if (result.error || !result.data?.signedUrl || !result.data.token) {
    return {
      ok: false,
      message: result.error?.message ?? "failed to create signed upload url",
    };
  }

  return {
    ok: true,
    bucket,
    path: result.data.path ?? input.storagePath,
    signedUrl: result.data.signedUrl,
    token: result.data.token,
  };
}
