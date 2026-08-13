import { createServiceSupabaseClient } from "../api/supabase";

const QUESTION_BANK_BUCKET = "question-bank";
const PDF_URL_TTL_SECONDS = 60 * 30;

/** Signed URL for a diagram question's PDF (service-role; caller must gate access). */
export async function createQuestionPdfSignedUrlFromPath(
  questionPdfPath: string | null | undefined,
  ttlSeconds = PDF_URL_TTL_SECONDS,
): Promise<string | null> {
  const trimmed = typeof questionPdfPath === "string" ? questionPdfPath.trim() : "";
  if (!trimmed) {
    return null;
  }

  const service = createServiceSupabaseClient();
  const signed = await service.storage
    .from(QUESTION_BANK_BUCKET)
    .createSignedUrl(trimmed, ttlSeconds);
  return signed.error ? null : (signed.data?.signedUrl ?? null);
}
