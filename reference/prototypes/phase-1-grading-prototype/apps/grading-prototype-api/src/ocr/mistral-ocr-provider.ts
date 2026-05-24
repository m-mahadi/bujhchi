import type { OcrDocument } from "@bujhchi/domain/paper-processing";
import { readFile } from "node:fs/promises";
import { config } from "../config.js";
import { googleApiHeaders } from "../adapters/google-auth.js";
import { postJson } from "../adapters/json.js";
import type { OcrProvider, OcrProviderInput } from "./ocr-provider.js";

export class MistralOcrProvider implements OcrProvider {
  async ocr(input: OcrProviderInput): Promise<OcrDocument> {
    const started = Date.now();
    const bytes = await readFile(input.filePath);
    const pageCount = countPdfPages(bytes);
    const chunks = chunkPages(pageCount, 30);
    const responses = [];

    for (const pages of chunks) {
      responses.push(await runOcrChunk(input, bytes, pages));
    }

    const pages = responses.flatMap((response, chunkIndex) => {
      const pageOffset = chunks.slice(0, chunkIndex).reduce((sum, chunk) => sum + chunk.length, 0);
      return (response.pages ?? []).map((page, index) => ({
        pageNumber: Number(page.index ?? index) + 1 + pageOffset,
        markdown: String(page.markdown ?? ""),
        text: String(page.markdown ?? ""),
        images: Array.isArray(page.images) ? page.images.map((image) => String(image.id ?? image.imageBase64 ?? "")).filter(Boolean) : [],
        confidence: readPageConfidence(page),
        warnings: []
      }));
    });

    if (pages.length === 0) {
      throw new Error("Mistral OCR returned no pages.");
    }

    const provider = config.mistralProvider === "direct" ? "mistral" : "mistral";
    const model = config.mistralProvider === "direct" ? config.mistralDirectOcrModel : config.mistralOcrModel;
    return {
      fileHash: input.fileHash,
      fileName: input.fileName,
      model,
      provider,
      pages,
      cost: {
        provider: config.mistralProvider === "direct" ? "mistral-direct" : "vertex-mistral",
        model,
        inputUnits: pages.length,
        outputUnits: pages.reduce((sum, page) => sum + page.markdown.length, 0),
        estimatedUsd: pages.length * config.mistralOcrPricePerPageUsd,
        notes: config.mistralOcrPricePerPageUsd > 0 ? [] : ["Set MISTRAL_OCR_PRICE_PER_PAGE_USD to estimate OCR spend."]
      },
      latencyMs: Date.now() - started,
      cacheHit: false
    };
  }
}

async function runOcrChunk(input: OcrProviderInput, bytes: Buffer, pages: number[]): Promise<MistralOcrResponse> {
  const model = config.mistralProvider === "direct" ? config.mistralDirectOcrModel : config.mistralOcrModel;
  const documentUrl = `data:${input.mimeType || "application/pdf"};base64,${bytes.toString("base64")}`;
  const body = {
    model,
    document: {
      type: "document_url",
      document_url: documentUrl,
      document_name: input.fileName
    },
    pages,
    include_image_base64: false,
    confidence_scores_granularity: "page"
  };

  if (config.mistralProvider === "direct") {
    if (!config.mistralApiKey) throw new Error("MISTRAL_API_KEY is required when MISTRAL_PROVIDER=direct.");
    return postJson<MistralOcrResponse>("https://api.mistral.ai/v1/ocr", body, {
      Authorization: `Bearer ${config.mistralApiKey}`
    });
  }

  const url = `https://${config.vertexLocation}-aiplatform.googleapis.com/v1/projects/${config.vertexProjectId}/locations/${config.vertexLocation}/publishers/mistralai/models/${config.mistralOcrModel}:rawPredict`;
  return postJson<MistralOcrResponse>(url, body, await googleApiHeaders());
}

function countPdfPages(bytes: Buffer): number {
  const text = bytes.toString("latin1");
  const matches = text.match(/\/Type\s*\/Page\b/g);
  return Math.max(1, matches?.length ?? 1);
}

function chunkPages(pageCount: number, chunkSize: number): number[][] {
  const pages = Array.from({ length: pageCount }, (_, index) => index);
  const chunks: number[][] = [];
  for (let index = 0; index < pages.length; index += chunkSize) {
    chunks.push(pages.slice(index, index + chunkSize));
  }
  return chunks;
}

function readPageConfidence(page: MistralOcrPage): number | undefined {
  const confidence = page.confidenceScores?.averagePageConfidenceScore ?? page.confidence_scores?.average_page_confidence_score;
  return typeof confidence === "number" ? confidence : undefined;
}

interface MistralOcrResponse {
  pages?: MistralOcrPage[];
}

interface MistralOcrPage {
  index?: number;
  markdown?: string;
  images?: Array<{ id?: string; imageBase64?: string; image_base64?: string }>;
  confidenceScores?: {
    averagePageConfidenceScore?: number;
  };
  confidence_scores?: {
    average_page_confidence_score?: number;
  };
}
