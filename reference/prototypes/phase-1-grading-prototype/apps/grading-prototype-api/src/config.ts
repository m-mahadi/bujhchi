import dotenv from "dotenv";
import path from "node:path";

dotenv.config({ path: path.resolve(process.cwd(), "../../.env") });
dotenv.config();

export const config = {
  port: Number(process.env.PORT ?? 8787),
  storeDir: process.env.PROTOTYPE_STORE_DIR ?? "./local-store",
  providerMode: (process.env.PROVIDER_MODE ?? "fake") as "fake" | "real",
  vertexAccessToken: process.env.VERTEX_ACCESS_TOKEN,
  mistralProvider: (process.env.MISTRAL_PROVIDER ?? "vertex") as "vertex" | "direct",
  mistralOcrModel: process.env.MISTRAL_OCR_MODEL ?? "mistral-ocr-2505",
  mistralDirectOcrModel: process.env.MISTRAL_DIRECT_OCR_MODEL ?? "mistral-ocr-latest",
  mistralOcrPricePerPageUsd: Number(process.env.MISTRAL_OCR_PRICE_PER_PAGE_USD ?? 0),
  mistralApiKey: process.env.MISTRAL_API_KEY,
  vertexApiKey: process.env.VERTEX_API_KEY,
  vertexProjectId: process.env.VERTEX_PROJECT_ID ?? "bujhchi",
  vertexLocation: process.env.VERTEX_LOCATION ?? "us-central1",
  geminiModel: process.env.GEMINI_GRADING_MODEL ?? "gemini-3.1-flash-lite",
  geminiFallbackModel: process.env.GEMINI_GRADING_FALLBACK_MODEL,
  geminiInputPricePer1MTokensUsd: Number(process.env.GEMINI_INPUT_PRICE_PER_1M_TOKENS_USD ?? 0),
  geminiOutputPricePer1MTokensUsd: Number(process.env.GEMINI_OUTPUT_PRICE_PER_1M_TOKENS_USD ?? 0),
  maxGradingOutputTokens: Number(process.env.MAX_GRADING_OUTPUT_TOKENS ?? 1200),
  sessionRunCap: Number(process.env.SESSION_RUN_CAP ?? 25),
  enableRawProviderPayloadLogs: process.env.ENABLE_RAW_PROVIDER_PAYLOAD_LOGS === "true"
};
