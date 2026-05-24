import { gradeAnswerResultSchema, gradingInputSchema } from "./schemas.js";
import { promptHash, selectPrompt } from "./prompts.js";
import type { GradeAnswerResult, GradingInput, GradingProviderPort } from "./types.js";

export async function gradeAnswer(input: GradingInput, adapter: GradingProviderPort): Promise<GradeAnswerResult> {
  const parsed = gradingInputSchema.parse(input);
  const prompt = selectPrompt(parsed.questionItem.markingMode);
  const providerOutput = await adapter.grade({
    prompt: {
      id: prompt.id,
      version: prompt.version,
      template: prompt.template,
      outputSchemaVersion: prompt.outputSchemaVersion,
      hash: promptHash(prompt)
    },
    gradingInput: parsed as GradingInput
  });
  const result = gradeAnswerResultSchema.parse(providerOutput);
  return {
    ...result,
    metadata: {
      ...result.metadata,
      validation_passed: true
    }
  };
}

export function normalizeWeakPoints(points: string[]): string[] {
  return Array.from(new Set(points.map((point) => point.trim()).filter(Boolean))).slice(0, 8);
}
