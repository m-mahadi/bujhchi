import * as dotenv from "dotenv";
import { GoogleAuth } from "google-auth-library";
import { existsSync, readFileSync } from "node:fs";
import * as path from "node:path";
import type { GradeResult, GradingContext, OutcomeType } from "@bujhchi/types";

dotenv.config({
  quiet: true,
});

dotenv.config({
  path: path.resolve(process.cwd(), ".env.local"),
  override: true,
  quiet: true,
});

type CaseName = "correct" | "wrong";

const questionText = `
Cambridge IGCSE Geography 0460 Paper 4, question 1(b)(i).

The students selected six sites along the river approximately 2 kilometres apart to do their fieldwork.
In pairs they measured the width of the river channel at each site using a tape measure.

Suggest two things the students could have done to make sure that their results were reliable.
[2 marks]
`.trim();

const markSchemeText = `
1(b)(i) Examples:
- check measurement by repeating process and take average;
- another student/pair checks the measurement;
- make sure the tape is taut/stretched out/tight/flexed;
- make sure the tape is at right angles/straight across the river.
Award 2 marks, one for each valid suggestion.
`.trim();

const fixtureDir = path.resolve(process.cwd(), "reference/fixtures/block-02");
const answerImages: Record<CaseName, string> = {
  correct: path.join(fixtureDir, "answer-correct-handwritten.jpg"),
  wrong: path.join(fixtureDir, "answer-wrong-handwritten.jpg"),
};

const vertexProjectId = process.env.VERTEX_PROJECT_ID ?? "bujhchi";
const vertexLocation = process.env.VERTEX_LOCATION ?? "us-central1";
const primaryModel = process.env.BLOCK02_GEMINI_MODEL ?? "gemini-3.1-flash-lite-preview";
const fallbackModel =
  process.env.BLOCK02_GEMINI_FALLBACK_MODEL ??
  process.env.GEMINI_GRADING_FALLBACK_MODEL ??
  "gemini-2.5-flash-lite";
const requestTimeoutMs = positiveIntegerEnv("BLOCK02_VERTEX_TIMEOUT_MS", 30_000);

async function main() {
  const caseArg = getArg("--case") ?? "correct";
  if (!["correct", "wrong", "both"].includes(caseArg)) {
    throw new Error("Use --case correct, --case wrong, or --case both.");
  }

  if (caseArg === "both") {
    const correct = await gradeCase("correct");
    const wrong = await gradeCase("wrong");
    process.stdout.write(JSON.stringify({ correct, wrong }, null, 2));
    process.stdout.write("\n");
    return;
  }

  const result = await gradeCase(caseArg as CaseName);
  process.stdout.write(JSON.stringify(result, null, 2));
  process.stdout.write("\n");
}

async function gradeCase(caseName: CaseName): Promise<GradeResult> {
  const startedAt = Date.now();
  const context: GradingContext = {
    question_text: questionText,
    question_max_marks: 2,
    mark_scheme_text: markSchemeText,
    answer_images: [readFixtureImage(caseName)],
    prompt_version: "block-02.v1",
    model_id: primaryModel,
  };

  const response = await generateWithFallback(context, caseName);
  const latencyMs = Date.now() - startedAt;
  return toGradeResult(response, context, latencyMs);
}

async function generateWithFallback(
  context: GradingContext,
  caseName: CaseName,
): Promise<{ model: string; response: GeminiResponse }> {
  const request = buildGeminiRequest(context, caseName);
  const headers = await googleApiHeaders();
  const models = Array.from(new Set([primaryModel, fallbackModel].filter(Boolean)));
  const errors: string[] = [];

  for (const [index, model] of models.entries()) {
    try {
      const response = await callGeminiModel(model, request, headers);
      return { model, response };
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
): Promise<GeminiResponse> {
  const url = `https://${vertexLocation}-aiplatform.googleapis.com/v1/projects/${vertexProjectId}/locations/${vertexLocation}/publishers/google/models/${model}:generateContent`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), requestTimeoutMs);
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
      throw new Error(`Provider request timed out after ${requestTimeoutMs}ms.`);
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

function buildGeminiRequest(context: GradingContext, caseName: CaseName): GeminiRequest {
  const answerImage = context.answer_images[0];
  if (!answerImage) {
    throw new Error("Missing answer image.");
  }

  return {
    systemInstruction: {
      role: "system",
      parts: [
        {
          text: `
You are an exam-marker assistant for Bujhchi.
Grade exactly one student answer against the supplied question and mark scheme.
Use the mark scheme as the only authority for marks.
Return only JSON. Match the requested GradeResult field names exactly.
Do not include markdown fences.
          `.trim(),
        },
      ],
    },
    contents: [
      {
        role: "user",
        parts: [
          {
            text: JSON.stringify(
              {
                case_name: caseName,
                required_output_shape: {
                  outcome_type:
                    "graded | blank | input_unreadable | system_failure",
                  marks_awarded: "number",
                  max_marks: context.question_max_marks,
                  feedback_student: "plain student-facing feedback",
                  feedback_teacher: "teacher-facing grading rationale",
                  tags: ["short weak-point tags"],
                  subpart_breakdown: [
                    {
                      label: "1",
                      marks_awarded: "number",
                      max_marks: "number",
                      comment: "mark-scheme evidence",
                    },
                  ],
                  raw_model_output: {
                    transcription: "best-effort answer transcription",
                    confidence_notes: "brief notes",
                  },
                  confidence_score: "number from 0 to 1",
                },
                marking_rules: [
                  "Award one mark for each valid reliability suggestion.",
                  "Award up to two marks total.",
                  "Do not award marks for suggestions unrelated to reliability of width measurement.",
                  "For the wrong-answer fixture, award zero if neither suggestion matches the mark scheme.",
                ],
                question_text: context.question_text,
                mark_scheme_text: context.mark_scheme_text,
              },
              null,
              2,
            ),
          },
          {
            text: `Student answer image for case "${caseName}" follows.`,
          },
          {
            inlineData: {
              mimeType: fixtureMimeType(caseName),
              data: answerImage.toString("base64"),
            },
          },
        ],
      },
    ],
    generationConfig: {
      // Keep sampling low for a deterministic smoke test while allowing model defaults elsewhere.
      temperature: 0,
      topP: 0.8,
      maxOutputTokens: 1000,
      responseMimeType: "application/json",
    },
  };
}

function toGradeResult(
  provider: { model: string; response: GeminiResponse },
  context: GradingContext,
  latencyMs: number,
): GradeResult {
  const firstCandidate = provider.response.candidates?.[0];
  const text = (firstCandidate?.content?.parts ?? [])
    .map((part) => part.text ?? "")
    .join("")
    .trim();
  if (!text) {
    throw new Error(
      `Gemini returned no text. finishReason=${firstCandidate?.finishReason ?? "unknown"}.`,
    );
  }

  const parsed = parseGradeResultText(text);
  const maxMarks = numberField(parsed.max_marks, "max_marks");
  const marksAwarded = numberInRange(parsed.marks_awarded, "marks_awarded", 0, maxMarks);
  const result: GradeResult = {
    outcome_type: parseOutcome(parsed.outcome_type),
    marks_awarded: marksAwarded,
    max_marks: maxMarks,
    feedback_student: stringField(parsed.feedback_student, "feedback_student"),
    feedback_teacher: stringField(parsed.feedback_teacher, "feedback_teacher"),
    tags: stringArrayField(parsed.tags, "tags"),
    subpart_breakdown: Array.isArray(parsed.subpart_breakdown)
      ? parsed.subpart_breakdown.map((item, index) => {
          const subpartMaxMarks = numberField(
            item?.max_marks,
            `subpart_breakdown[${index}].max_marks`,
          );

          return {
            label: stringField(item?.label, `subpart_breakdown[${index}].label`),
            marks_awarded: numberInRange(
              item?.marks_awarded,
              `subpart_breakdown[${index}].marks_awarded`,
              0,
              subpartMaxMarks,
            ),
            max_marks: subpartMaxMarks,
            comment: stringField(item?.comment, `subpart_breakdown[${index}].comment`),
          };
        })
      : [],
    raw_model_output: {
      model: provider.model,
      requested_model: context.model_id,
      usage_metadata: provider.response.usageMetadata ?? null,
      latency_ms: latencyMs,
      latency_kind: "end_to_end_includes_auth_and_fallback_probe",
      provider_text: text,
      parsed_raw_model_output: parsed.raw_model_output ?? null,
    },
    confidence_score: numberInRange(parsed.confidence_score, "confidence_score", 0, 1),
  };

  if (result.max_marks !== context.question_max_marks) {
    throw new Error(
      `Expected max_marks ${context.question_max_marks}, got ${result.max_marks}.`,
    );
  }

  return result;
}

function parseOutcome(value: unknown): OutcomeType {
  if (
    value === "graded" ||
    value === "blank" ||
    value === "input_unreadable" ||
    value === "system_failure"
  ) {
    return value;
  }
  throw new Error(`Invalid outcome_type: ${String(value)}`);
}

function numberField(value: unknown, name: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error(`Expected numeric ${name}.`);
  }
  return value;
}

function numberInRange(value: unknown, name: string, min: number, max: number): number {
  const numberValue = numberField(value, name);
  if (numberValue < min || numberValue > max) {
    throw new Error(`Expected ${name} to be between ${min} and ${max}.`);
  }
  return numberValue;
}

function stringField(value: unknown, name: string): string {
  if (typeof value !== "string" || value.length === 0) {
    throw new Error(`Expected non-empty string ${name}.`);
  }
  return value;
}

function stringArrayField(value: unknown, name: string): string[] {
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) {
    throw new Error(`Expected string array ${name}.`);
  }
  return value;
}

function readFixtureImage(caseName: CaseName): Buffer {
  const imagePath = answerImages[caseName];
  if (!existsSync(imagePath)) {
    throw new Error(`Missing Block 02 answer fixture for "${caseName}": ${imagePath}`);
  }
  return readFileSync(imagePath);
}

function fixtureMimeType(caseName: CaseName): "image/jpeg" | "image/png" {
  const extension = path.extname(answerImages[caseName]).toLowerCase();
  if (extension === ".jpg" || extension === ".jpeg") return "image/jpeg";
  if (extension === ".png") return "image/png";
  throw new Error(`Unsupported answer fixture image type: ${answerImages[caseName]}`);
}

function shouldTryNextModel(message: string): boolean {
  const lower = message.toLowerCase();
  return (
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

function positiveIntegerEnv(name: string, fallback: number): number {
  const rawValue = process.env[name];
  if (!rawValue) return fallback;

  const value = Number(rawValue);
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`Expected ${name} to be a positive integer number of milliseconds.`);
  }
  return value;
}

function parseGradeResultText(text: string): Partial<GradeResult> {
  const normalized = stripJsonFence(text);
  try {
    return JSON.parse(normalized) as Partial<GradeResult>;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(
      `Gemini returned malformed GradeResult JSON: ${message}\nRaw response first 2000 chars:\n${normalized.slice(
        0,
        2000,
      )}`,
    );
  }
}

function stripJsonFence(text: string): string {
  return text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "");
}

function getArg(name: string): string | undefined {
  const args = process.argv.slice(2);
  const equalsPrefix = `${name}=`;

  for (const [index, arg] of args.entries()) {
    if (arg === name) {
      const value = args[index + 1];
      if (!value || value.startsWith("--")) {
        throw new Error(`Missing value for ${name}.`);
      }
      return value;
    }

    if (arg.startsWith(equalsPrefix)) {
      const value = arg.slice(equalsPrefix.length);
      if (!value) {
        throw new Error(`Missing value for ${name}.`);
      }
      return value;
    }
  }

  return undefined;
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

interface GeminiResponse {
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

main().catch((error) => {
  console.error(error instanceof Error ? error.stack ?? error.message : error);
  process.exit(1);
});
