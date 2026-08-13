import sharp from "sharp";
import { describe, expect, it } from "vitest";

import {
  GRADING_IMAGE_JPEG_QUALITY,
  GRADING_IMAGE_MAX_EDGE_PX,
  prepareAnswerImageForGrading,
} from "../src/image-prep";

describe("prepareAnswerImageForGrading", () => {
  it("downscales large images to the grading edge cap", async () => {
    const input = await sharp({
      create: {
        width: 2200,
        height: 3200,
        channels: 3,
        background: { r: 255, g: 255, b: 255 },
      },
    })
      .jpeg({ quality: 95 })
      .toBuffer();

    const prepared = await prepareAnswerImageForGrading(input);
    const meta = await sharp(prepared.buffer).metadata();

    expect(prepared.transformed).toBe(true);
    expect(Math.max(meta.width ?? 0, meta.height ?? 0)).toBeLessThanOrEqual(
      GRADING_IMAGE_MAX_EDGE_PX,
    );
    expect(meta.format).toBe("jpeg");
    expect(prepared.original_bytes).toBe(input.byteLength);
    expect(prepared.optimized_bytes).toBe(prepared.buffer.byteLength);
  });

  it("leaves already-small images unchanged", async () => {
    const input = await sharp({
      create: {
        width: 900,
        height: 1200,
        channels: 3,
        background: { r: 255, g: 255, b: 255 },
      },
    })
      .png()
      .toBuffer();

    const prepared = await prepareAnswerImageForGrading(input);

    expect(prepared.transformed).toBe(false);
    expect(prepared.buffer.equals(input)).toBe(true);
    expect(prepared.optimized_bytes).toBe(input.byteLength);
  });

  it("keeps the configured JPEG quality constant for resized images", async () => {
    const input = await sharp({
      create: {
        width: 2000,
        height: 2000,
        channels: 3,
        background: { r: 255, g: 255, b: 255 },
      },
    })
      .png()
      .toBuffer();

    const prepared = await prepareAnswerImageForGrading(input);
    const meta = await sharp(prepared.buffer).metadata();

    expect(prepared.transformed).toBe(true);
    expect(meta.format).toBe("jpeg");
    expect(GRADING_IMAGE_JPEG_QUALITY).toBe(80);
  });
});
