import { afterEach, describe, expect, it } from "vitest";

import {
  DEFAULT_REAL_GRADING_MODEL_ID,
  GRADING_MODEL_ID,
  resolveRealGradingModelId,
} from "../src/grading-worker/types.js";

describe("grading model selection", () => {
  afterEach(() => {
    delete process.env.BLOCK06_GEMINI_MODEL;
    delete process.env.GEMINI_GRADING_MODEL;
    delete process.env.BLOCK02_GEMINI_MODEL;
  });

  it("keeps the committed fake model id separate from the real grading model", () => {
    expect(GRADING_MODEL_ID).toBe("fake-grade");
    expect(resolveRealGradingModelId({})).toBe(DEFAULT_REAL_GRADING_MODEL_ID);
  });

  it("uses the same real-model env precedence as the Gemini grading provider", () => {
    expect(
      resolveRealGradingModelId({
        BLOCK02_GEMINI_MODEL: "block02-model",
        GEMINI_GRADING_MODEL: "grading-model",
        BLOCK06_GEMINI_MODEL: "block06-model",
      }),
    ).toBe("block06-model");

    expect(
      resolveRealGradingModelId({
        BLOCK02_GEMINI_MODEL: "block02-model",
        GEMINI_GRADING_MODEL: "grading-model",
      }),
    ).toBe("grading-model");

    expect(
      resolveRealGradingModelId({
        BLOCK02_GEMINI_MODEL: "block02-model",
      }),
    ).toBe("block02-model");
  });
});
