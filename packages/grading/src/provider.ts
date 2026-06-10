import type { GradingContext } from "@bujhchi/types";
import { GoogleAuth } from "google-auth-library";

import type { ProviderMessage, ProviderPart } from "./types";

export interface ProviderGenerateOptions {
  /**
   * Optional Gemini responseSchema (OpenAPI-subset). When set, the model is
   * constrained to emit JSON matching the schema — guarantees valid, properly
   * escaped JSON even for content full of quotes/special characters (e.g. math).
   */
  responseSchema?: unknown;
  /** Override the per-call output token budget. */
  maxOutputTokens?: number;
}

export interface GradingProvider {
  generate(
    ctx: GradingContext,
    messages: ProviderMessage[],
    options?: ProviderGenerateOptions,
  ): Promise<ProviderCallResult>;
}

export interface ProviderCallResult {
  provider: string;
  requested_model: string;
  model: string;
  text: string;
  usage_metadata: GeminiUsageMetadata | null;
  latency_ms: number;
  response: GeminiResponse;
}

export interface VertexGeminiProviderConfig {
  projectId: string;
  location: string;
  defaultModel: string;
  fallbackModel?: string;
  timeoutMs: number;
  maxOutputTokens?: number;
  thinkingLevel: "MINIMAL" | "LOW" | "MEDIUM" | "HIGH";
}

export function createVertexGeminiProvider(
  config: Partial<VertexGeminiProviderConfig> = {},
): GradingProvider {
  const resolvedConfig = resolveVertexGeminiConfig(config);

  return {
    async generate(
      ctx: GradingContext,
      messages: ProviderMessage[],
      options?: ProviderGenerateOptions,
    ): Promise<ProviderCallResult> {
      return generateWithFallback(ctx, messages, resolvedConfig, options);
    },
  };
}

export function resolveVertexGeminiConfig(
  overrides: Partial<VertexGeminiProviderConfig> = {},
): VertexGeminiProviderConfig {
  return {
    projectId: overrides.projectId ?? process.env.VERTEX_PROJECT_ID ?? "bujhchi",
    location: overrides.location ?? process.env.VERTEX_LOCATION ?? "us-central1",
    defaultModel:
      overrides.defaultModel ??
      firstConfiguredValue([
        "BLOCK06_GEMINI_MODEL",
        "GEMINI_GRADING_MODEL",
        "BLOCK02_GEMINI_MODEL",
      ]) ??
      "gemini-2.5-flash-lite",
    fallbackModel:
      overrides.fallbackModel ??
      firstConfiguredValue([
        "BLOCK06_GEMINI_FALLBACK_MODEL",
        "GEMINI_GRADING_FALLBACK_MODEL",
        "BLOCK02_GEMINI_FALLBACK_MODEL",
      ]) ??
      "gemini-2.5-flash-lite",
    timeoutMs:
      overrides.timeoutMs ??
      positiveIntegerEnv("BLOCK06_VERTEX_TIMEOUT_MS") ??
      positiveIntegerEnv("BLOCK02_VERTEX_TIMEOUT_MS") ??
      120_000,
    maxOutputTokens:
      overrides.maxOutputTokens ??
      positiveIntegerEnv("BLOCK06_GEMINI_MAX_OUTPUT_TOKENS"),
    thinkingLevel:
      overrides.thinkingLevel ??
      parseThinkingLevel(process.env.BLOCK06_GEMINI_THINKING_LEVEL) ??
      "MEDIUM",
  };
}

async function generateWithFallback(
  ctx: GradingContext,
  messages: ProviderMessage[],
  config: VertexGeminiProviderConfig,
  options?: ProviderGenerateOptions,
): Promise<ProviderCallResult> {
  const headers = await googleApiHeaders();
  const requestedModel = ctx.model_id || config.defaultModel;
  const models = Array.from(
    new Set([requestedModel, config.fallbackModel].filter(isNonEmptyString)),
  );
  const errors: string[] = [];
  if (models.length === 0) {
    throw new Error("No Gemini model configured for grading.");
  }

  for (const [index, model] of models.entries()) {
    const startedAt = Date.now();

    try {
      const request = buildGeminiRequest(messages, model, ctx, config, options);
      const response = await callGeminiModel(model, request, headers, config);
      const text = extractResponseText(response);

      return {
        provider: "vertex-gemini",
        requested_model: requestedModel,
        model,
        text,
        usage_metadata: response.usageMetadata ?? null,
        latency_ms: Date.now() - startedAt,
        response,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      errors.push(`${model}: ${message}`);
      const isLastModel = index === models.length - 1;
      if (isLastModel || !shouldTryNextModel(message)) {
        break;
      }
    }
  }

  throw new Error(`Vertex grading call failed.\n${errors.join("\n")}`);
}

function buildGeminiRequest(
  messages: ProviderMessage[],
  model: string,
  ctx: GradingContext,
  config: VertexGeminiProviderConfig,
  options?: ProviderGenerateOptions,
): GeminiRequest {
  const systemMessage = messages.find((message) => message.role === "system");
  const userMessages = messages.filter((message) => message.role === "user");
  if (userMessages.length === 0) {
    throw new Error("Cannot call Gemini without a user message.");
  }

  return {
    ...(systemMessage
      ? {
          systemInstruction: {
            parts: systemMessage.parts.map(toGeminiPart),
          },
        }
      : {}),
    contents: userMessages.map((message) => ({
      role: "user",
      parts: message.parts.map(toGeminiPart),
    })),
    generationConfig: {
      temperature: 0,
      topP: 0.8,
      maxOutputTokens:
        options?.maxOutputTokens ??
        config.maxOutputTokens ??
        maxOutputTokensForMarks(ctx.question_max_marks),
      responseMimeType: "application/json",
      ...(options?.responseSchema ? { responseSchema: options.responseSchema } : {}),
      ...(isGemini3Model(model)
        ? {
            thinkingConfig: {
              thinkingLevel: config.thinkingLevel,
            },
          }
        : {}),
    },
  };
}

function toGeminiPart(part: ProviderPart): GeminiPart {
  if ("text" in part) {
    return { text: part.text };
  }

  return {
    inlineData: {
      mimeType: part.inlineData.mimeType,
      data: part.inlineData.data,
    },
  };
}

async function googleApiHeaders(): Promise<Record<string, string>> {
  if (process.env.VERTEX_API_KEY) {
    return { "x-goog-api-key": process.env.VERTEX_API_KEY };
  }

  if (process.env.VERTEX_ACCESS_TOKEN) {
    return { Authorization: `Bearer ${process.env.VERTEX_ACCESS_TOKEN}` };
  }

  const auth = new GoogleAuth({
    scopes: "https://www.googleapis.com/auth/cloud-platform",
  });
  const token = await auth.getAccessToken();
  if (!token) {
    throw new Error(
      "No Google access token available. Set VERTEX_API_KEY, VERTEX_ACCESS_TOKEN, GOOGLE_APPLICATION_CREDENTIALS, or configure Google ADC.",
    );
  }

  return { Authorization: `Bearer ${token}` };
}

async function callGeminiModel(
  model: string,
  body: GeminiRequest,
  headers: Record<string, string>,
  config: VertexGeminiProviderConfig,
): Promise<GeminiResponse> {
  const host =
    config.location === "global"
      ? "aiplatform.googleapis.com"
      : `${config.location}-aiplatform.googleapis.com`;
  const url = `https://${host}/v1/projects/${config.projectId}/locations/${config.location}/publishers/google/models/${model}:generateContent`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), config.timeoutMs);
  let response: Response;

  try {
    response = await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...headers,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } catch (error) {
    const maybeError = error as { name?: string; message?: string };
    if (maybeError.name === "AbortError") {
      throw new Error(`Provider request timed out after ${config.timeoutMs}ms.`);
    }

    throw new Error(
      `Provider request failed before response: ${maybeError.message ?? String(error)}`,
    );
  } finally {
    clearTimeout(timeout);
  }

  const text = await response.text();
  if (!response.ok) {
    throw new Error(`Provider request failed ${response.status}: ${text.slice(0, 1000)}`);
  }

  return JSON.parse(text) as GeminiResponse;
}

function extractResponseText(response: GeminiResponse): string {
  const firstCandidate = response.candidates?.[0];
  const text = (firstCandidate?.content?.parts ?? [])
    .map((part) => part.text ?? "")
    .join("")
    .trim();

  if (!text) {
    throw new Error(
      `Gemini returned no text. finishReason=${firstCandidate?.finishReason ?? "unknown"}.`,
    );
  }

  return text;
}

function shouldTryNextModel(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes("returned no text") ||
    lower.includes("404") ||
    lower.includes("not found") ||
    lower.includes("403") ||
    lower.includes("429") ||
    /provider request failed 5\d\d/.test(lower) ||
    lower.includes("timed out") ||
    lower.includes("econnreset") ||
    lower.includes("etimedout") ||
    lower.includes("econnrefused") ||
    lower.includes("fetch failed") ||
    lower.includes("failed before response") ||
    lower.includes("network")
  );
}

function positiveIntegerEnv(name: string): number | undefined {
  const rawValue = process.env[name];
  if (!rawValue) return undefined;

  const value = Number(rawValue);
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`Expected ${name} to be a positive integer number of milliseconds.`);
  }

  return value;
}

function firstConfiguredValue(names: string[]): string | undefined {
  for (const name of names) {
    const value = process.env[name];
    if (value) return value;
  }

  return undefined;
}

function isNonEmptyString(value: string | undefined): value is string {
  return typeof value === "string" && value.length > 0;
}

function isGemini3Model(model: string): boolean {
  return /^gemini-3(?:\.|-)/.test(model);
}

function parseThinkingLevel(
  value: string | undefined,
): VertexGeminiProviderConfig["thinkingLevel"] | undefined {
  const normalized = value?.toUpperCase();
  if (
    normalized === "MINIMAL" ||
    normalized === "LOW" ||
    normalized === "MEDIUM" ||
    normalized === "HIGH"
  ) {
    return normalized;
  }

  return undefined;
}

function maxOutputTokensForMarks(maxMarks: number): number {
  // Thinking tokens count against this budget on gemini-3* models; hard scans
  // can burn thousands of tokens thinking before any answer text appears, and
  // an exhausted budget surfaces as "Gemini returned no text". Keep generous
  // headroom — output tokens are only billed when actually generated.
  if (maxMarks <= 5) return 16_384;
  if (maxMarks <= 15) return 24_576;
  return 32_768;
}

interface GeminiRequest {
  systemInstruction?: {
    parts: GeminiPart[];
  };
  contents: Array<{
    role: "user";
    parts: GeminiPart[];
  }>;
  generationConfig: {
    temperature: number;
    topP: number;
    maxOutputTokens: number;
    responseMimeType: "application/json";
    responseSchema?: unknown;
    thinkingConfig?: {
      thinkingLevel: "MINIMAL" | "LOW" | "MEDIUM" | "HIGH";
    };
  };
}

type GeminiPart =
  | { text: string }
  | {
      inlineData: {
        mimeType: string;
        data: string;
      };
    };

export interface GeminiResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{ text?: string }>;
    };
    finishReason?: string;
  }>;
  usageMetadata?: GeminiUsageMetadata;
}

export interface GeminiUsageMetadata {
  promptTokenCount?: number;
  candidatesTokenCount?: number;
  totalTokenCount?: number;
}
