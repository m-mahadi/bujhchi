import { createServiceSupabaseClient } from "../api/supabase";

export const ANSWER_IMAGES_BUCKET = "answer-images";

/**
 * Mints a short-lived signed upload URL the device PUTs image bytes to directly.
 * The bucket enforces the 2 MiB / JPEG-PNG limits, so the server never sees bytes.
 */
export async function createAnswerImageSignedUploadUrl(
  storagePath: string,
): Promise<{ ok: true; signedUrl: string } | { ok: false; message: string }> {
  const service = createServiceSupabaseClient();
  const result = await service.storage.from(ANSWER_IMAGES_BUCKET).createSignedUploadUrl(storagePath);

  if (result.error || !result.data?.signedUrl) {
    return {
      ok: false,
      message: result.error?.message ?? "failed to create signed upload url",
    };
  }

  return { ok: true, signedUrl: result.data.signedUrl };
}
