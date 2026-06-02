import type { ServiceClient } from "../lib/supabase.js";
import { ANSWER_IMAGES_BUCKET, type AnswerImageFetcher } from "./types.js";

/**
 * Default production image fetcher: downloads each answer page from the private
 * `answer-images` bucket in page order and returns the raw bytes as buffers.
 * Throws on any download failure so the worker classifies it as a retryable
 * IMAGE_FETCH_FAILED (and dead-letters after the read threshold). Storage paths
 * never appear in the thrown message.
 */
export function createStorageImageFetcher(
  supabase: ServiceClient,
): AnswerImageFetcher {
  return async (images) => {
    const ordered = [...images].sort((a, b) => a.page_order - b.page_order);
    const buffers: Buffer[] = [];

    for (const image of ordered) {
      const { data, error } = await supabase.storage
        .from(ANSWER_IMAGES_BUCKET)
        .download(image.storage_path);

      if (error || !data) {
        throw new Error("answer image download failed");
      }

      const arrayBuffer = await data.arrayBuffer();
      buffers.push(Buffer.from(arrayBuffer));
    }

    return buffers;
  };
}
