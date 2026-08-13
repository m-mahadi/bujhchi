import { createHash } from "node:crypto";

import type { GradingContext } from "@bujhchi/types";
import { GoogleAuth } from "google-auth-library";

import type { ProviderMessage, ProviderPart, ProviderTextPart } from "./types";

export interface ProviderGenerateOptions {
  /**
   * Optional Gemini responseSchema (OpenAPI-subset). When set, the model is
   * constrained to emit JSON matching the schema — guarantees valid, properly
   * escaped JSON even for content full of quotes/special characters (e.g. math).
   */
  responseSchema?: unknown;
  /** Override the per-call output token budget. */
  maxOutputTokens?: number;
  /**
   * Prompt-cache mode for this call.
   * - `default`: try explicit cachedContents for grading prompts, then fall
   *   back to the original prompt shape (implicit cache can still hit).
   * - `disabled`: never use explicit cachedContents.
   * - `explicit-only`: require explicit cachedContents or throw.
   */
  promptCacheMode?: "default" | "disabled" | "explicit-only";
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
  prompt_cache?: {
    mode: "explicit" | "implicit" | "disabled";
    reason?: string;
    cache_name?: string | null;
    refreshed?: boolean;
  } | null;
}

export interface VertexGeminiProviderConfig {
  projectId: string;
  location: string;
  defaultModel: string;
  fallbackModel?: string;
  timeoutMs: number;
  maxOutputTokens?: number;
  thinkingLevel: "MINIMAL" | "LOW" | "MEDIUM" | "HIGH";
  promptCacheTtlSeconds: number;
  promptCacheRefreshSkewMs: number;
}

interface GradingPromptCachePlan {
  promptVersion: string;
  staticHash: string;
  systemParts: ProviderPart[];
  cachedUserParts: ProviderPart[];
  freshMessages: ProviderMessage[];
}

interface PromptCacheEntry {
  cacheName: string;
  expireAtMs: number;
  staticHash: string;
}

interface PromptCacheState {
  entry?: PromptCacheEntry;
  pending?: Promise<PromptCacheResolution>;
  unsupportedUntilMs?: number;
}

interface PromptCacheResolution {
  entry: PromptCacheEntry | null;
  refreshed: boolean;
  reason?: string;
}

interface PromptCacheRequest {
  messages: ProviderMessage[];
  cacheName?: string;
  cacheKey?: string;
  metadata: NonNullable<ProviderCallResult["prompt_cache"]>;
}

const promptCacheStates = new Map<string, PromptCacheState>();
const EXPLICIT_CACHE_UNSUPPORTED_COOLDOWN_MS = 15 * 60_000;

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
    // Default to the global endpoint: gemini-3.x models 404 on us-central1 for
    // this project but resolve on global (probed 2026-06-10). 2.5-flash-lite
    // works on both, so this is safe for extraction too.
    location: overrides.location ?? process.env.VERTEX_LOCATION ?? "global",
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
    promptCacheTtlSeconds: overrides.promptCacheTtlSeconds ?? 3600,
    promptCacheRefreshSkewMs: overrides.promptCacheRefreshSkewMs ?? 60_000,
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
      let promptCache = await resolvePromptCacheRequest(
        messages,
        model,
        config,
        headers,
        options,
      );

      let response: GeminiResponse | null = null;
      let text: string | null = null;

      for (let cacheAttempt = 0; cacheAttempt < 2; cacheAttempt += 1) {
        try {
          const request = buildGeminiRequest(
            promptCache.messages,
            model,
            ctx,
            config,
            options,
            promptCache.cacheName,
          );
          response = await callGeminiModel(model, request, headers, config);
          text = extractResponseText(response);
          break;
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          const shouldRefreshExpiredCache =
            promptCache.metadata.mode === "explicit" &&
            cacheAttempt === 0 &&
            promptCache.cacheKey &&
            looksLikeMissingCacheError(message);

          if (!shouldRefreshExpiredCache) {
            throw error;
          }

          invalidatePromptCache(promptCache.cacheKey!);
          promptCache = await resolvePromptCacheRequest(
            messages,
            model,
            config,
            headers,
            options,
            true,
          );
        }
      }

      if (!response || !text) {
        throw new Error("Gemini returned no text.");
      }

      return {
        provider: "vertex-gemini",
        requested_model: requestedModel,
        model,
        text,
        usage_metadata: response.usageMetadata ?? null,
        latency_ms: Date.now() - startedAt,
        response,
        prompt_cache: promptCache.metadata,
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
  cachedContent?: string,
): GeminiRequest {
  const systemMessage = cachedContent
    ? undefined
    : messages.find((message) => message.role === "system");
  const userMessages = messages.filter((message) => message.role === "user");
  if (userMessages.length === 0) {
    throw new Error("Cannot call Gemini without a user message.");
  }

  return {
    ...(cachedContent ? { cachedContent } : {}),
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

async function resolvePromptCacheRequest(
  messages: ProviderMessage[],
  model: string,
  config: VertexGeminiProviderConfig,
  headers: Record<string, string>,
  options?: ProviderGenerateOptions,
  forceRefresh = false,
): Promise<PromptCacheRequest> {
  const mode = options?.promptCacheMode ?? "default";
  if (mode === "disabled") {
    return {
      messages,
      metadata: { mode: "disabled", reason: "disabled" },
    };
  }

  const plan = buildGradingPromptCachePlan(messages);
  if (!plan) {
    if (mode === "explicit-only") {
      throw new Error("Explicit prompt caching requires the standard grading prompt shape.");
    }

    return {
      messages,
      metadata: { mode: "disabled", reason: "not_cacheable" },
    };
  }

  if (!supportsExplicitPromptCache(model)) {
    if (mode === "explicit-only") {
      throw new Error(`Explicit prompt caching is unavailable for model '${model}'.`);
    }

    return {
      messages,
      metadata: { mode: "implicit", reason: "model_not_supported" },
    };
  }

  const cacheKey = promptCacheKey(config, plan.promptVersion, model);
  const resolution = await getOrCreatePromptCache(
    cacheKey,
    plan,
    model,
    config,
    headers,
    forceRefresh,
    mode === "explicit-only",
  );

  if (!resolution.entry) {
    if (mode === "explicit-only") {
      throw new Error(
        `Explicit prompt caching is unavailable for model '${model}': ${resolution.reason ?? "unknown"}.`,
      );
    }

    return {
      messages,
      metadata: { mode: "implicit", reason: resolution.reason ?? "unsupported" },
    };
  }

  return {
    messages: plan.freshMessages,
    cacheName: resolution.entry.cacheName,
    cacheKey,
    metadata: {
      mode: "explicit",
      cache_name: resolution.entry.cacheName,
      refreshed: resolution.refreshed,
    },
  };
}

function buildGradingPromptCachePlan(
  messages: ProviderMessage[],
): GradingPromptCachePlan | null {
  const systemMessage = messages.find((message) => message.role === "system");
  const userMessages = messages.filter((message) => message.role === "user");
  if (!systemMessage || userMessages.length !== 1) {
    return null;
  }

  const userMessage = userMessages[0];
  if (!userMessage) {
    return null;
  }
  const [payloadPart] = userMessage.parts;
  if (!payloadPart || !isTextPart(payloadPart)) {
    return null;
  }

  let payload: unknown;
  try {
    payload = JSON.parse(payloadPart.text);
  } catch {
    return null;
  }

  if (!isRecord(payload)) {
    return null;
  }

  if (
    typeof payload.question_text !== "string" ||
    typeof payload.mark_scheme_text !== "string" ||
    !Number.isFinite(Number(payload.max_marks)) ||
    typeof payload.prompt_version !== "string" ||
    !("output_schema" in payload) ||
    typeof payload.instruction !== "string"
  ) {
    return null;
  }

  const staticPayload = {
    output_schema: payload.output_schema,
    prompt_version: payload.prompt_version,
    instruction: payload.instruction,
  };
  const dynamicPayload = {
    question_text: payload.question_text,
    mark_scheme_text: payload.mark_scheme_text,
    max_marks: Number(payload.max_marks),
  };
  const trailingTextParts = userMessage.parts
    .slice(1)
    .filter(isTextPart)
    .map((part) => ({ text: part.text } satisfies ProviderTextPart));
  const imageParts = userMessage.parts
    .slice(1)
    .filter((part) => !isTextPart(part));

  const cachedUserParts: ProviderPart[] = [
    { text: JSON.stringify(staticPayload, null, 2) },
    ...trailingTextParts,
  ];
  const freshMessages: ProviderMessage[] = [
    {
      role: "user",
      parts: [
        { text: JSON.stringify(dynamicPayload, null, 2) },
        ...imageParts,
      ],
    },
  ];

  return {
    promptVersion: payload.prompt_version,
    staticHash: hashPromptCacheContent(systemMessage.parts, cachedUserParts),
    systemParts: systemMessage.parts,
    cachedUserParts,
    freshMessages,
  };
}

async function getOrCreatePromptCache(
  cacheKey: string,
  plan: GradingPromptCachePlan,
  model: string,
  config: VertexGeminiProviderConfig,
  headers: Record<string, string>,
  forceRefresh: boolean,
  strict: boolean,
): Promise<PromptCacheResolution> {
  const state = promptCacheStates.get(cacheKey) ?? {};
  promptCacheStates.set(cacheKey, state);
  const now = Date.now();
  const existing =
    !forceRefresh &&
    state.entry &&
    state.entry.staticHash === plan.staticHash &&
    state.entry.expireAtMs - config.promptCacheRefreshSkewMs > now
      ? state.entry
      : undefined;
  if (existing) {
    return { entry: existing, refreshed: false };
  }

  if (!forceRefresh && state.pending) {
    return state.pending;
  }

  if (!forceRefresh && state.unsupportedUntilMs && state.unsupportedUntilMs > now && !strict) {
    return { entry: null, refreshed: false, reason: "unsupported_recently" };
  }

  const pending = createPromptCache(plan, model, config, headers)
    .then((entry) => {
      state.entry = entry;
      state.unsupportedUntilMs = undefined;
      return { entry, refreshed: true } satisfies PromptCacheResolution;
    })
    .catch((error) => {
      const message = error instanceof Error ? error.message : String(error);
      state.entry = undefined;
      if (!strict && looksLikeUnsupportedCacheError(message)) {
        state.unsupportedUntilMs = Date.now() + EXPLICIT_CACHE_UNSUPPORTED_COOLDOWN_MS;
        return {
          entry: null,
          refreshed: false,
          reason: "unsupported",
        } satisfies PromptCacheResolution;
      }
      throw error;
    })
    .finally(() => {
      if (state.pending === pending) {
        state.pending = undefined;
      }
    });

  state.pending = pending;
  return pending;
}

async function createPromptCache(
  plan: GradingPromptCachePlan,
  model: string,
  config: VertexGeminiProviderConfig,
  headers: Record<string, string>,
): Promise<PromptCacheEntry> {
  const host = vertexApiHost(config.location);
  const url = `https://${host}/v1/projects/${config.projectId}/locations/${config.location}/cachedContents`;
  const response = await postVertexJson(
    url,
    {
      model: `projects/${config.projectId}/locations/${config.location}/publishers/google/models/${model}`,
      displayName: promptCacheDisplayName(plan.promptVersion, model),
      systemInstruction: {
        parts: plan.systemParts.map(toGeminiPart),
      },
      contents: [
        {
          role: "user",
          parts: plan.cachedUserParts.map(toGeminiPart),
        },
      ],
      ttl: `${config.promptCacheTtlSeconds}s`,
    },
    headers,
    config.timeoutMs,
  );

  const body = JSON.parse(response) as CachedContentResponse;
  if (typeof body.name !== "string" || body.name.length === 0) {
    throw new Error("Cached content creation returned no cache name.");
  }

  return {
    cacheName: body.name,
    expireAtMs: parseCacheExpiry(body.expireTime, config.promptCacheTtlSeconds),
    staticHash: plan.staticHash,
  };
}

function invalidatePromptCache(cacheKey: string): void {
  promptCacheStates.delete(cacheKey);
}

function hashPromptCacheContent(
  systemParts: ProviderPart[],
  cachedUserParts: ProviderPart[],
): string {
  const hash = createHash("sha256");
  for (const part of [...systemParts, ...cachedUserParts]) {
    if (isTextPart(part)) {
      hash.update("text\0");
      hash.update(part.text);
      hash.update("\0");
    }
  }
  return hash.digest("hex");
}

function promptCacheKey(
  config: VertexGeminiProviderConfig,
  promptVersion: string,
  model: string,
): string {
  return `${config.projectId}\0${config.location}\0${promptVersion}\0${model}`;
}

function promptCacheDisplayName(promptVersion: string, model: string): string {
  const safe = `${promptVersion}-${model}`.replace(/[^a-zA-Z0-9-]+/g, "-");
  return `grading-${safe}`.slice(0, 120);
}

function parseCacheExpiry(
  expireTime: string | undefined,
  ttlSeconds: number,
): number {
  if (expireTime) {
    const parsed = Date.parse(expireTime);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }

  return Date.now() + ttlSeconds * 1000;
}

function supportsExplicitPromptCache(model: string): boolean {
  return /^gemini(?:[.-]|$)/i.test(model);
}

function looksLikeUnsupportedCacheError(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes("cachedcontents") ||
    lower.includes("cached content") ||
    lower.includes("context cache") ||
    lower.includes("prompt cache") ||
    lower.includes("not supported") ||
    lower.includes("unsupported") ||
    lower.includes("unrecognized field") ||
    lower.includes("invalid argument") ||
    /provider request failed (400|404|501)/.test(lower)
  );
}

function looksLikeMissingCacheError(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    /provider request failed 404/.test(lower) &&
    (lower.includes("cachedcontents") ||
      lower.includes("cached content") ||
      lower.includes("cachedcontent"))
  );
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

async function postVertexJson(
  url: string,
  body: unknown,
  headers: Record<string, string>,
  timeoutMs: number,
): Promise<string> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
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
      throw new Error(`Provider request timed out after ${timeoutMs}ms.`);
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

  return text;
}

async function callGeminiModel(
  model: string,
  body: GeminiRequest,
  headers: Record<string, string>,
  config: VertexGeminiProviderConfig,
): Promise<GeminiResponse> {
  const host = vertexApiHost(config.location);
  const url = `https://${host}/v1/projects/${config.projectId}/locations/${config.location}/publishers/google/models/${model}:generateContent`;
  const text = await postVertexJson(url, body, headers, config.timeoutMs);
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

function vertexApiHost(location: string): string {
  return location === "global"
    ? "aiplatform.googleapis.com"
    : `${location}-aiplatform.googleapis.com`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isTextPart(part: ProviderPart): part is ProviderTextPart {
  return "text" in part;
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
  cachedContent?: string;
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
  cachedContentTokenCount?: number;
}

interface CachedContentResponse {
  name?: string;
  expireTime?: string;
}
