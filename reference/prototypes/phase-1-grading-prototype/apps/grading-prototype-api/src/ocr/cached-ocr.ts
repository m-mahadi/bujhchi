import type { OcrDocument } from "@bujhchi/domain/paper-processing";
import { readJson, storePath, writeJson } from "../local-store.js";
import type { OcrProvider, OcrProviderInput } from "./ocr-provider.js";

export async function runCachedOcr(input: OcrProviderInput, provider: OcrProvider): Promise<OcrDocument> {
  const cachePath = storePath("ocr-cache", `${input.fileHash}.json`);
  const cached = await readJson<OcrDocument>(cachePath);
  if (cached) return { ...cached, cacheHit: true };

  const ocr = await provider.ocr(input);
  await writeJson(cachePath, ocr);
  return ocr;
}
