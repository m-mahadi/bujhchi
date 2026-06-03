import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import type { GradingContext } from "@bujhchi/types";
import { describe, expect, it } from "vitest";

import { ACTIVE_PROMPT_VERSION, buildGradingPrompt } from "../src";
import type { ProviderImagePart, ProviderMessage } from "../src/types";

const pngBuffer = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00]);
const jpegBuffer = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00]);

function createContext(
  overrides: Partial<GradingContext> = {},
): GradingContext {
  return {
    question_text: "State two adaptations of red blood cells.",
    question_max_marks: 2,
    mark_scheme_text: "Any two from: no nucleus; biconcave shape; haemoglobin.",
    answer_images: [pngBuffer, jpegBuffer],
    prompt_version: ACTIVE_PROMPT_VERSION,
    model_id: "test-model",
    ...overrides,
  };
}

function textPart(message: ProviderMessage, index: number): string {
  const part = message.parts[index];
  expect(part).toBeDefined();
  expect("text" in part!).toBe(true);
  return "text" in part! ? part.text : "";
}

function imagePart(message: ProviderMessage, index: number): ProviderImagePart {
  const part = message.parts[index];
  expect(part).toBeDefined();
  expect("inlineData" in part!).toBe(true);
  return part as ProviderImagePart;
}

describe("buildGradingPrompt", () => {
  it("returns exactly one system message and one user message", () => {
    const messages = buildGradingPrompt(createContext());

    expect(messages).toHaveLength(2);
    expect(messages[0]?.role).toBe("system");
    expect(messages[1]?.role).toBe("user");
  });

  it("includes required system prompt content", () => {
    const [systemMessage] = buildGradingPrompt(createContext());
    expect(systemMessage).toBeDefined();
    const systemText = textPart(systemMessage!, 0);

    for (const requiredPhrase of [
      "mark scheme",
      "equivalent wording",
      "OWTTE",
      "Do not over-credit vague",
      "M marks",
      "A marks",
      "B marks",
      "Override",
      "show-that",
      "CSO",
      "bounds",
      "dependent marks",
      "error carried forward",
      "ECF",
      "max caps",
      "first-N",
      "levels-based",
      "best-fit",
      "holistically",
      "segment by segment",
      "needs-human-review",
      "Transcribe",
      "preserving the student's wording as written",
      "Do not silently correct spelling",
      "Do not withhold marks for spelling",
      "must equal the sum",
      "confidence_score is below 0.7",
      "crossed-out",
      "marked \"skip\"",
      "outcome_type \"graded\"",
      "blank",
      "unreadable",
      "untrusted",
      "system_failure",
      "output_schema",
      "JSON",
    ]) {
      expect(systemText).toContain(requiredPhrase);
    }
  });

  it("generalizes selection rules beyond any two from", () => {
    const [systemMessage] = buildGradingPrompt(createContext());
    expect(systemMessage).toBeDefined();
    const systemText = textPart(systemMessage!, 0);

    expect(systemText).toContain("any N from");
    expect(systemText).not.toContain("any two from / selection rules");
  });

  it("adds two text parts plus one image part per answer image", () => {
    const [, userMessage] = buildGradingPrompt(createContext());

    expect(userMessage).toBeDefined();
    expect(userMessage!.parts).toHaveLength(4);
  });

  it("encodes each image as base64 with a supported MIME type", () => {
    const [, userMessage] = buildGradingPrompt(createContext());
    expect(userMessage).toBeDefined();

    for (const part of userMessage!.parts.slice(2)) {
      expect("inlineData" in part).toBe(true);
      const image = part as ProviderImagePart;
      expect(["image/jpeg", "image/png"]).toContain(image.inlineData.mimeType);
      expect(Buffer.from(image.inlineData.data, "base64").toString("base64")).toBe(
        image.inlineData.data,
      );
    }
  });

  it("detects PNG and JPEG magic bytes", () => {
    const [, userMessage] = buildGradingPrompt(createContext());
    expect(userMessage).toBeDefined();

    expect(imagePart(userMessage!, 2).inlineData.mimeType).toBe("image/png");
    expect(imagePart(userMessage!, 3).inlineData.mimeType).toBe("image/jpeg");
  });

  it("falls back to JPEG for unknown image signatures", () => {
    const [, userMessage] = buildGradingPrompt(
      createContext({ answer_images: [Buffer.from([0x00, 0x01, 0x02])] }),
    );
    expect(userMessage).toBeDefined();

    expect(imagePart(userMessage!, 2).inlineData.mimeType).toBe("image/jpeg");
  });

  it("supports an empty answer_images array", () => {
    const [, userMessage] = buildGradingPrompt(
      createContext({ answer_images: [] }),
    );

    expect(userMessage).toBeDefined();
    expect(userMessage!.parts).toHaveLength(2);
  });

  it("includes max marks in the user prompt", () => {
    const [, userMessage] = buildGradingPrompt(
      createContext({ question_max_marks: 7 }),
    );

    expect(userMessage).toBeDefined();
    expect(textPart(userMessage!, 0)).toContain('"max_marks": 7');
  });

  it("includes prompt version in the user prompt", () => {
    const [, userMessage] = buildGradingPrompt(
      createContext({ prompt_version: ACTIVE_PROMPT_VERSION }),
    );

    expect(userMessage).toBeDefined();
    expect(textPart(userMessage!, 0)).toContain(ACTIVE_PROMPT_VERSION);
  });

  it("does not import provider SDK packages", () => {
    const promptPath = fileURLToPath(new URL("../src/prompt.ts", import.meta.url));
    const source = readFileSync(promptPath, "utf8");

    expect(source).not.toMatch(
      /from\s+["'](?:@google\/genai|google-auth-library|@anthropic-ai\/sdk|openai)["']/,
    );
  });
});
