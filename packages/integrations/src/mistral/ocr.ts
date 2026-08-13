export const MISTRAL_OCR_MODEL = "mistral-ocr-latest";

/** Rough demo cost: Mistral OCR 3 is about $2 / 1_000 pages → 0.2 paisa per page in our ledger scale. */
export const MISTRAL_OCR_COST_PAISA_PER_PAGE = 0.2;

export interface MistralOcrPage {
  index: number;
  markdown: string;
}

export interface MistralOcrResult {
  pages: MistralOcrPage[];
  model: string;
  page_count: number;
  estimated_cost_paisa: number;
  latency_ms: number;
}

interface MistralOcrApiPage {
  index?: number;
  markdown?: string;
}

interface MistralOcrApiResponse {
  pages?: MistralOcrApiPage[];
  model?: string;
  usage_info?: {
    pages_processed?: number;
  };
}

export class MistralOcrError extends Error {
  readonly status?: number;

  constructor(message: string, options: { status?: number; cause?: unknown } = {}) {
    super(message, { cause: options.cause });
    this.name = "MistralOcrError";
    this.status = options.status;
  }
}

export async function mistralOcrPdf(input: {
  pdfBytes: Uint8Array;
  apiKey: string;
  model?: string;
}): Promise<MistralOcrResult> {
  const startedAt = Date.now();
  const model = input.model ?? MISTRAL_OCR_MODEL;
  const base64 = Buffer.from(input.pdfBytes).toString("base64");
  const documentUrl = `data:application/pdf;base64,${base64}`;

  const response = await fetch("https://api.mistral.ai/v1/ocr", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${input.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      document: {
        type: "document_url",
        document_url: documentUrl,
      },
      table_format: "markdown",
    }),
  });

  const bodyText = await response.text();
  if (!response.ok) {
    throw new MistralOcrError(`Mistral OCR failed (${response.status}): ${bodyText.slice(0, 500)}`, {
      status: response.status,
    });
  }

  let payload: MistralOcrApiResponse;
  try {
    payload = JSON.parse(bodyText) as MistralOcrApiResponse;
  } catch (error) {
    throw new MistralOcrError("Mistral OCR returned non-JSON.", { cause: error });
  }

  const pages = (payload.pages ?? [])
    .map((page, index) => ({
      index: typeof page.index === "number" ? page.index : index,
      markdown: typeof page.markdown === "string" ? page.markdown.trim() : "",
    }))
    .filter((page) => page.markdown.length > 0)
    .sort((a, b) => a.index - b.index);

  if (pages.length === 0) {
    throw new MistralOcrError("Mistral OCR returned no readable pages.");
  }

  const pageCount = payload.usage_info?.pages_processed ?? pages.length;
  const latencyMs = Date.now() - startedAt;

  return {
    pages,
    model: payload.model ?? model,
    page_count: pageCount,
    estimated_cost_paisa: Math.max(1, Math.round(pageCount * MISTRAL_OCR_COST_PAISA_PER_PAGE)),
    latency_ms: latencyMs,
  };
}
