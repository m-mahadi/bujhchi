import type { OcrDocument } from "@bujhchi/domain/paper-processing";

export interface OcrProviderInput {
  filePath: string;
  fileName: string;
  fileHash: string;
  mimeType: string;
}

export interface OcrProvider {
  ocr(input: OcrProviderInput): Promise<OcrDocument>;
}
