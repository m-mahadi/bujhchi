import sharp from "sharp";

export const GRADING_IMAGE_MAX_EDGE_PX = 1500;
export const GRADING_IMAGE_JPEG_QUALITY = 80;

export interface PreparedAnswerImage {
  buffer: Buffer;
  transformed: boolean;
  original_bytes: number;
  optimized_bytes: number;
  original_width: number | null;
  original_height: number | null;
  optimized_width: number | null;
  optimized_height: number | null;
}

export async function prepareAnswerImageForGrading(
  buffer: Buffer,
): Promise<PreparedAnswerImage> {
  const original_bytes = buffer.byteLength;

  try {
    const original = sharp(buffer, { failOn: "none" }).rotate();
    const metadata = await original.metadata();
    const original_width = metadata.width ?? null;
    const original_height = metadata.height ?? null;
    const longestEdge = Math.max(original_width ?? 0, original_height ?? 0);

    if (longestEdge <= GRADING_IMAGE_MAX_EDGE_PX) {
      return {
        buffer,
        transformed: false,
        original_bytes,
        optimized_bytes: original_bytes,
        original_width,
        original_height,
        optimized_width: original_width,
        optimized_height: original_height,
      };
    }

    const optimizedBuffer = await sharp(buffer, { failOn: "none" })
      .rotate()
      .resize({
        width: GRADING_IMAGE_MAX_EDGE_PX,
        height: GRADING_IMAGE_MAX_EDGE_PX,
        fit: "inside",
        withoutEnlargement: true,
      })
      // Keep text edges clearer than default 4:2:0 subsampling.
      .jpeg({ quality: GRADING_IMAGE_JPEG_QUALITY, mozjpeg: true, chromaSubsampling: "4:4:4" })
      .toBuffer();

    const optimized = await sharp(optimizedBuffer, { failOn: "none" }).metadata();

    return {
      buffer: optimizedBuffer,
      transformed: true,
      original_bytes,
      optimized_bytes: optimizedBuffer.byteLength,
      original_width,
      original_height,
      optimized_width: optimized.width ?? null,
      optimized_height: optimized.height ?? null,
    };
  } catch {
    return {
      buffer,
      transformed: false,
      original_bytes,
      optimized_bytes: original_bytes,
      original_width: null,
      original_height: null,
      optimized_width: null,
      optimized_height: null,
    };
  }
}

export async function prepareAnswerImagesForGrading(
  images: Buffer[],
): Promise<PreparedAnswerImage[]> {
  return Promise.all(images.map((image) => prepareAnswerImageForGrading(image)));
}
