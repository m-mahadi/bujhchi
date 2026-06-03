import { describe, expect, it } from "vitest";

import {
  ACTIVE_PROMPT_VERSION,
  buildGradingPrompt,
  getPrompt,
  listPromptVersions,
} from "../src";
import type { GradingContext } from "@bujhchi/types";

function ctx(version: string): GradingContext {
  return {
    question_text: "q",
    question_max_marks: 2,
    mark_scheme_text: "ms",
    answer_images: [],
    prompt_version: version,
    model_id: "test-model",
  };
}

describe("prompt registry", () => {
  it("getPrompt returns the active definition", () => {
    const def = getPrompt(ACTIVE_PROMPT_VERSION);
    expect(def.version).toBe(ACTIVE_PROMPT_VERSION);
  });

  it("getPrompt throws on an unregistered version", () => {
    expect(() => getPrompt("does-not-exist")).toThrowError(
      /unknown prompt version: does-not-exist/,
    );
  });

  it("listPromptVersions includes the active version", () => {
    expect(listPromptVersions()).toContain(ACTIVE_PROMPT_VERSION);
  });

  it("buildGradingPrompt resolves via the registry", () => {
    const messages = buildGradingPrompt(ctx(ACTIVE_PROMPT_VERSION));
    expect(messages).toHaveLength(2);
    expect(messages[0]?.role).toBe("system");
  });

  it("buildGradingPrompt propagates the throw for an unknown version", () => {
    expect(() => buildGradingPrompt(ctx("nope"))).toThrowError(
      /unknown prompt version/,
    );
  });
});
