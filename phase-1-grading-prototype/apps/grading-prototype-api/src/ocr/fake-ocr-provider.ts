import type { OcrDocument, OcrPage } from "@bujhchi/domain/paper-processing";
import { config } from "../config.js";
import type { OcrProvider, OcrProviderInput } from "./ocr-provider.js";

const pageManifest: Record<string, number> = {
  "4ba0-01-que": 20,
  "4ba0-01-rms": 18,
  "4eb1-01-que": 36,
  "4eb1-01-rms": 21,
  "4mb1-01-que": 24,
  "4mb1-01-rms": 26,
  "4ph1-1p-que": 36,
  "4ph1-1p-rms": 17,
  "4pm1-01-que": 32,
  "4pm1-01-rms": 32
};

export class FakeOcrProvider implements OcrProvider {
  async ocr(input: OcrProviderInput): Promise<OcrDocument> {
    const started = Date.now();
    const lower = input.fileName.toLowerCase();
    const pageCount = Object.entries(pageManifest).find(([key]) => lower.includes(key))?.[1] ?? 12;
    const isMs = lower.includes("rms") || lower.includes("mark");
    const pages: OcrPage[] = Array.from({ length: pageCount }, (_, index) => {
      const pageNumber = index + 1;
      const firstQuestion = index + 1;
      return {
        pageNumber,
        markdown: buildPageMarkdown(input.fileName, isMs, firstQuestion, pageNumber),
        text: buildPageMarkdown(input.fileName, isMs, firstQuestion, pageNumber),
        confidence: 0.42,
        warnings: ["fake_ocr_for_local_smoke", "replace_with_mistral_for_quality_eval"]
      };
    });

    return {
      fileHash: input.fileHash,
      fileName: input.fileName,
      model: config.mistralOcrModel,
      provider: "fake",
      pages,
      cost: {
        provider: "fake",
        model: config.mistralOcrModel,
        inputUnits: pageCount,
        outputUnits: pages.reduce((sum, page) => sum + page.markdown.length, 0),
        estimatedUsd: 0,
        notes: ["fake OCR does not call Mistral"]
      },
      latencyMs: Date.now() - started,
      cacheHit: false
    };
  }
}

function buildPageMarkdown(fileName: string, isMs: boolean, firstQuestion: number, pageNumber: number): string {
  const prefix = isMs ? "Mark scheme" : "Question";
  const lines = [`${fileName} page ${pageNumber}`];
  for (let offset = 0; offset < 2; offset += 1) {
    const questionNumber = firstQuestion + offset;
    lines.push(`${prefix} ${questionNumber}. ${isMs ? "Award marks from the official rubric. Max marks may vary." : "Answer the item using the source material. Show working where needed."}`);
  }
  return lines.join("\n");
}
