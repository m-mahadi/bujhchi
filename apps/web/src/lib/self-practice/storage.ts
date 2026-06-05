import { randomUUID } from "node:crypto";

import {
  bucketForSelfPracticeFileKind,
  kindDirectoryForSelfPracticeFileKind,
  type SelfPracticeFileKind,
} from "@bujhchi/contracts";

import { createServiceSupabaseClient } from "../api/supabase";

export function buildSelfPracticeStoragePath(input: {
  studentId: string;
  sessionId: string;
  fileKind: SelfPracticeFileKind;
  fileId?: string;
}): string {
  const fileId = input.fileId ?? randomUUID();
  const kindDir = kindDirectoryForSelfPracticeFileKind(input.fileKind);
  return `students/${input.studentId}/self-practice/${input.sessionId}/${kindDir}/${fileId}.pdf`;
}

export async function createSelfPracticeSignedUploadUrl(input: {
  fileKind: SelfPracticeFileKind;
  storagePath: string;
}): Promise<
  | { ok: true; bucket: string; path: string; signedUrl: string; token: string }
  | { ok: false; message: string }
> {
  const bucket = bucketForSelfPracticeFileKind(input.fileKind);
  const service = createServiceSupabaseClient();
  const result = await service.storage.from(bucket).createSignedUploadUrl(input.storagePath);

  if (result.error || !result.data?.signedUrl || !result.data.token) {
    return { ok: false, message: result.error?.message ?? "failed to create signed upload url" };
  }

  return {
    ok: true,
    bucket,
    path: result.data.path ?? input.storagePath,
    signedUrl: result.data.signedUrl,
    token: result.data.token,
  };
}

/**
 * Best-effort check that an uploaded object's bytes are present. Used before
 * enqueueing setup so a student who has not finished both PUTs does not burn a
 * setup attempt. Returns "missing" only on a definitive not-found; storage
 * errors return "unknown" (caller decides whether to fail open).
 */
export async function selfPracticeObjectExists(
  bucket: string,
  storagePath: string,
): Promise<"present" | "missing" | "unknown"> {
  const slash = storagePath.lastIndexOf("/");
  const folder = slash >= 0 ? storagePath.slice(0, slash) : "";
  const fileName = slash >= 0 ? storagePath.slice(slash + 1) : storagePath;

  const service = createServiceSupabaseClient();
  const result = await service.storage.from(bucket).list(folder, { search: fileName });

  if (result.error) {
    return "unknown";
  }

  const found = (result.data ?? []).some((entry) => entry.name === fileName);
  return found ? "present" : "missing";
}
