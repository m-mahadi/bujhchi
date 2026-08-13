import { createServiceSupabaseClient } from "../api/supabase";

// Block 31 — answer evidence.
//
// `answer_upload_images` is admin-only under RLS (migration 012), so reads use
// the service client and authorization is enforced explicitly by the caller
// (the teacher who owns the batch or the student who uploaded it). The same
// helpers back the evidence API route and the server-rendered viewer page.

export const ANSWER_IMAGES_BUCKET = "answer-images";
export const EVIDENCE_URL_TTL_SECONDS = 120;

export type EvidenceImageRow = {
  id: string;
  storage_path: string;
  page_order: number;
  student_id: string;
  teacher_id: string;
  batch_id: string;
  answer_upload_id: string;
};

export async function loadAnswerImage(imageId: string): Promise<EvidenceImageRow | null> {
  const service = createServiceSupabaseClient();
  const row = await service
    .from("answer_upload_images")
    .select("id, storage_path, page_order, student_id, teacher_id, batch_id, answer_upload_id")
    .eq("id", imageId)
    .maybeSingle();
  if (row.error) {
    throw row.error;
  }
  return (row.data as EvidenceImageRow | null) ?? null;
}

export async function createEvidenceSignedUrl(
  storagePath: string,
): Promise<{ ok: true; signedUrl: string } | { ok: false; message: string }> {
  const service = createServiceSupabaseClient();
  const result = await service.storage
    .from(ANSWER_IMAGES_BUCKET)
    .createSignedUrl(storagePath, EVIDENCE_URL_TTL_SECONDS);

  if (result.error || !result.data?.signedUrl) {
    return { ok: false, message: result.error?.message ?? "failed to create signed url" };
  }
  return { ok: true, signedUrl: result.data.signedUrl };
}

// Batch variant: sign every path in a single request (one round-trip instead of
// one per page) and return a path → signed-URL map. Paths that fail to sign are
// omitted, so callers keep their existing skip-on-failure behaviour.
export async function createEvidenceSignedUrls(
  storagePaths: string[],
): Promise<Map<string, string>> {
  const signed = new Map<string, string>();
  if (storagePaths.length === 0) {
    return signed;
  }
  const service = createServiceSupabaseClient();
  const result = await service.storage
    .from(ANSWER_IMAGES_BUCKET)
    .createSignedUrls(storagePaths, EVIDENCE_URL_TTL_SECONDS);
  if (result.error || !result.data) {
    return signed;
  }
  for (const item of result.data) {
    if (item.path && item.signedUrl && !item.error) {
      signed.set(item.path, item.signedUrl);
    }
  }
  return signed;
}
