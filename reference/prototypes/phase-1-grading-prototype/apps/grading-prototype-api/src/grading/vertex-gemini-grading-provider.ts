import { readFile } from "node:fs/promises";
import type { GradingProviderPort, ProviderGradeInput } from "@bujhchi/domain/grading";
import { config } from "../config.js";
import { googleApiHeaders } from "../adapters/google-auth.js";
import { parseJsonObject, postJson } from "../adapters/json.js";
import { storePath } from "../local-store.js";

export class VertexGeminiGradingProvider implements GradingProviderPort {
  async grade(input: ProviderGradeInput): Promise<unknown> {
    const started = Date.now();
    const request = await buildGeminiRequest(input);
    const headers = await googleApiHeaders();
    const { response, model } = await generateWithPrimaryOrFallback(request, headers);
    const latencyMs = Date.now() - started;
    const text = response.candidates?.[0]?.content?.parts?.map((part) => part.text ?? "").join("").trim();
    if (!text) {
      throw new Error(`Gemini returned no text. Finish reason: ${response.candidates?.[0]?.finishReason ?? "unknown"}`);
    }

    const modelResult = parseJsonObject(text) as Record<string, unknown>;
    const usage = response.usageMetadata;
    const promptTokens = usage?.promptTokenCount ?? 0;
    const outputTokens = usage?.candidatesTokenCount ?? 0;
    const estimatedUsd =
      (promptTokens / 1_000_000) * config.geminiInputPricePer1MTokensUsd +
      (outputTokens / 1_000_000) * config.geminiOutputPricePer1MTokensUsd;

    return {
      ...modelResult,
      model,
      prompt_version: input.prompt.version,
      schema_version: input.prompt.outputSchemaVersion,
      input_hashes: input.gradingInput.inputHashes,
      estimated_cost: {
        provider: "vertex-gemini",
        model,
        inputUnits: promptTokens,
        outputUnits: outputTokens,
        estimatedUsd,
        notes: estimatedUsd > 0 ? [] : ["Set GEMINI_INPUT_PRICE_PER_1M_TOKENS_USD and GEMINI_OUTPUT_PRICE_PER_1M_TOKENS_USD to estimate spend."]
      },
      latency_ms: latencyMs,
      metadata: {
        provider: "vertex-gemini",
        prompt_id: input.prompt.id,
        prompt_hash: input.prompt.hash,
        output_token_limit: input.gradingInput.gradingOptions.maxOutputTokens,
        validation_passed: true
      }
    };
  }
}

async function generateWithPrimaryOrFallback(
  request: GeminiRequest,
  headers: Record<string, string>
): Promise<{ response: GeminiGenerateContentResponse; model: string }> {
  try {
    return { response: await callGeminiModel(config.geminiModel, request, headers), model: config.geminiModel };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (!config.geminiFallbackModel || !message.includes("404")) throw error;
    return { response: await callGeminiModel(config.geminiFallbackModel, request, headers), model: config.geminiFallbackModel };
  }
}

async function callGeminiModel(
  model: string,
  request: GeminiRequest,
  headers: Record<string, string>
): Promise<GeminiGenerateContentResponse> {
  const url = `https://${config.vertexLocation}-aiplatform.googleapis.com/v1/projects/${config.vertexProjectId}/locations/${config.vertexLocation}/publishers/google/models/${model}:generateContent`;
  return postJson<GeminiGenerateContentResponse>(url, request, headers);
}

async function buildGeminiRequest(input: ProviderGradeInput): Promise<GeminiRequest> {
  const parts: GeminiPart[] = [
    { text: buildUserPrompt(input) },
    ...(await buildAnswerEvidenceParts(input))
  ];

  return {
    systemInstruction: {
      role: "system",
      parts: [{ text: input.prompt.template }]
    },
    contents: [
      {
        role: "user",
        parts
      }
    ],
    generationConfig: {
      temperature: 0.1,
      topP: 0.8,
      maxOutputTokens: input.gradingInput.gradingOptions.maxOutputTokens,
      responseMimeType: "application/json"
    }
  };
}

function buildUserPrompt(input: ProviderGradeInput): string {
  const grading = input.gradingInput;
  return JSON.stringify(
    {
      task: "Grade exactly one student answer item. Do not grade the full paper.",
      required_output_shape: {
        status: "completed | input_unreadable | invalid_input | system_failed | needs_human_review",
        score_awarded: "number",
        score_max: "number",
        marking_mode: grading.questionItem.markingMode,
        rubric_breakdown: [
          {
            mark_id: "string",
            mark_type: "M | A | B | point | level | holistic | unknown",
            max_marks: "number",
            awarded_marks: "number",
            reason: "concise evidence-based reason",
            evidence_refs: ["answer-image-1 or supplied text ref"],
            uncertainty: "low | medium | high",
            follow_through_from: "optional string"
          }
        ],
        rejected_claims: ["string"],
        missing_evidence: ["string"],
        student_feedback: "student-facing feedback",
        weak_points: ["string"],
        evidence_notes: ["string"],
        confidence: "0 to 1",
        needs_human_review_reason: "optional string",
        source_refs: [{ kind: "question | mark_scheme | answer", ref: "string" }]
      },
      subject_profile: grading.subjectProfile,
      paper_code: grading.paperCode,
      target_question: grading.targetQuestion,
      question_context: {
        id: grading.questionItem.id,
        selected_pages: grading.questionItem.selectedPages,
        extracted_text: grading.questionItem.extractedText,
        ambiguity_flags: grading.questionItem.ambiguityFlags
      },
      mark_scheme_context: {
        id: grading.markSchemeItem.id,
        selected_pages: grading.markSchemeItem.selectedPages,
        extracted_text: grading.markSchemeItem.extractedText,
        mark_scheme_kind: grading.markSchemeItem.markSchemeKind,
        ambiguity_flags: grading.markSchemeItem.ambiguityFlags
      },
      grading_options: grading.gradingOptions
    },
    null,
    2
  );
}

async function buildAnswerEvidenceParts(input: ProviderGradeInput): Promise<GeminiPart[]> {
  const parts: GeminiPart[] = [];
  for (const evidence of input.gradingInput.answerEvidence) {
    parts.push({ text: `Answer evidence ${evidence.id}: ${evidence.fileName}` });
    for (const relativePath of evidence.renderedImages) {
      if (relativePath === "provider-check-inline") continue;
      const bytes = await readFile(storePath(relativePath));
      if (evidence.mimeType.startsWith("text/")) {
        parts.push({ text: bytes.toString("utf8") });
      } else {
        parts.push({
          inlineData: {
            mimeType: evidence.mimeType,
            data: bytes.toString("base64")
          }
        });
      }
    }
    if (evidence.extractedTextIfAny) parts.push({ text: evidence.extractedTextIfAny });
  }
  return parts;
}

interface GeminiRequest {
  systemInstruction: {
    role: "system";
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

interface GeminiGenerateContentResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{ text?: string }>;
    };
    finishReason?: string;
  }>;
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    totalTokenCount?: number;
  };
}
