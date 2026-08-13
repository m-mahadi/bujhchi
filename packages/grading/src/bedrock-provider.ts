// Bedrock (Converse API) grading provider.
//
// Implements the same `GradingProvider` interface as the Vertex/Gemini
// provider, so grade() can route the primary attempt or the escalation
// attempt to Amazon Bedrock by swapping the provider instance only.
//
// Promoted from evals/ on 2026-07-02 after the us-west-2 quota unblock; the
// gold-set bake-off report lives in evals/reports/. Credentials come from the
// standard AWS env chain (AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY /
// AWS_REGION) — never hard-coded.

import {
  BedrockRuntimeClient,
  ConverseCommand,
  type ContentBlock,
  type SystemContentBlock,
} from "@aws-sdk/client-bedrock-runtime";

import type { GradingContext } from "@bujhchi/types";

import type {
  GeminiResponse,
  GeminiUsageMetadata,
  GradingProvider,
  ProviderCallResult,
} from "./provider";
import type { ProviderMessage, ProviderPart } from "./types";

export interface BedrockProviderConfig {
  region?: string;
  modelId?: string;
  /** Bedrock output token cap. Kimi K2.5 supports up to 16K; 8K is ample for a grade JSON. */
  maxTokens?: number;
  /** Low temperature for deterministic grading. */
  temperature?: number;
  /** Per-call timeout. Keeps the escalation chain under the queue visibility timeout. */
  timeoutMs?: number;
}

export const DEFAULT_BEDROCK_GRADING_MODEL = "moonshotai.kimi-k2.5";

export function resolveBedrockGradingModelId(
  env: Record<string, string | undefined> = process.env,
): string {
  return env.BEDROCK_GRADING_MODEL ?? DEFAULT_BEDROCK_GRADING_MODEL;
}

export function createBedrockProvider(
  config: BedrockProviderConfig = {},
): GradingProvider {
  const region = config.region ?? process.env.AWS_REGION ?? "us-west-2";
  const defaultModel = config.modelId ?? resolveBedrockGradingModelId();
  const maxTokens = config.maxTokens ?? 8192;
  const temperature = config.temperature ?? 0;
  const timeoutMs = config.timeoutMs ?? 120_000;
  const client = new BedrockRuntimeClient({ region });

  return {
    async generate(
      ctx: GradingContext,
      messages: ProviderMessage[],
    ): Promise<ProviderCallResult> {
      const requestedModel = ctx.model_id || defaultModel;
      const { system, content } = toBedrockPayload(messages);

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      const startedAt = Date.now();
      let response;
      try {
        response = await client.send(
          new ConverseCommand({
            modelId: requestedModel,
            system,
            messages: [{ role: "user", content }],
            inferenceConfig: { maxTokens, temperature },
          }),
          { abortSignal: controller.signal },
        );
      } catch (error) {
        const maybeError = error as { name?: string; message?: string };
        if (maybeError.name === "AbortError") {
          throw new Error(`Provider request timed out after ${timeoutMs}ms.`);
        }
        throw error;
      } finally {
        clearTimeout(timer);
      }
      const latencyMs = Date.now() - startedAt;

      const text = extractText(response.output?.message?.content);
      const usageMetadata = toUsageMetadata(response.usage);

      return {
        provider: "bedrock",
        requested_model: requestedModel,
        model: requestedModel,
        text,
        usage_metadata: usageMetadata,
        latency_ms: latencyMs,
        response: toGeminiResponseStub(text, usageMetadata, response.stopReason),
        prompt_cache: null,
      };
    },
  };
}

/**
 * Maps the provider-agnostic message shape (system/user parts with text +
 * inline base64 images) onto Bedrock Converse's split system/messages layout.
 * System parts become `system` blocks; user parts become the single user
 * turn's content blocks. Images are decoded from base64 to raw bytes.
 */
function toBedrockPayload(messages: ProviderMessage[]): {
  system: SystemContentBlock[];
  content: ContentBlock[];
} {
  const system: SystemContentBlock[] = [];
  const content: ContentBlock[] = [];

  for (const message of messages) {
    if (message.role === "system") {
      for (const part of message.parts) {
        if ("text" in part) {
          system.push({ text: part.text });
        }
      }
      continue;
    }
    for (const part of message.parts) {
      content.push(toContentBlock(part));
    }
  }

  return { system, content };
}

function toContentBlock(part: ProviderPart): ContentBlock {
  if ("text" in part) {
    return { text: part.text };
  }

  const bytes = Buffer.from(part.inlineData.data, "base64");
  if (part.inlineData.mimeType === "application/pdf") {
    return { document: { format: "pdf", name: "document", source: { bytes } } };
  }
  const format = part.inlineData.mimeType === "image/png" ? "png" : "jpeg";
  return { image: { format, source: { bytes } } };
}

function extractText(content: ContentBlock[] | undefined): string {
  if (!content) return "";
  const parts: string[] = [];
  for (const block of content) {
    if (block && typeof block === "object" && "text" in block) {
      const value = (block as { text?: unknown }).text;
      if (typeof value === "string") {
        parts.push(value);
      }
    }
  }
  return parts.join("");
}

function toUsageMetadata(
  usage:
    | { inputTokens?: number; outputTokens?: number; totalTokens?: number }
    | undefined,
): GeminiUsageMetadata | null {
  if (!usage) return null;
  return {
    promptTokenCount: usage.inputTokens,
    candidatesTokenCount: usage.outputTokens,
    totalTokenCount: usage.totalTokens,
  };
}

/**
 * The GradingProvider contract requires a `response` shaped like GeminiResponse.
 * Downstream grade()/eval paths only read `text` + `usage_metadata`; this stub
 * keeps the type honest without pretending to be a real Gemini payload.
 */
function toGeminiResponseStub(
  text: string,
  usageMetadata: GeminiUsageMetadata | null,
  stopReason: string | undefined,
): GeminiResponse {
  return {
    candidates: [
      { content: { parts: [{ text }] }, finishReason: stopReason },
    ],
    usageMetadata: usageMetadata ?? undefined,
  };
}
