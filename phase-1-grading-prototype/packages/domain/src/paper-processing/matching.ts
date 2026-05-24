import type { MarkSchemeItem, QuestionItem, QuestionMarkSchemeMatch } from "./types.js";

export const MATCHING_VERSION = "qp-ms-matching.v0.1";

export function matchQuestionsToMarkScheme(questions: QuestionItem[], markSchemeItems: MarkSchemeItem[]): QuestionMarkSchemeMatch[] {
  return questions.map((question) => {
    const exact = markSchemeItems.find((item) => item.questionNumber === question.questionNumber);
    if (!exact) {
      return {
        questionItemId: question.id,
        confidence: 0,
        ambiguityFlags: ["no_matching_mark_scheme_item", "manual_match_required"]
      };
    }

    const inheritedFlags = [...question.ambiguityFlags, ...exact.ambiguityFlags];
    return {
      questionItemId: question.id,
      markSchemeItemId: exact.id,
      confidence: Math.min(0.95, Math.max(0.2, (question.confidence + exact.confidence) / 2)),
      ambiguityFlags: inheritedFlags.length > 0 ? Array.from(new Set(inheritedFlags)) : []
    };
  });
}
