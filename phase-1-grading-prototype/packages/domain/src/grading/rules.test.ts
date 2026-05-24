import { describe, expect, it } from "vitest";
import { gradeAnswer } from "./rules.js";
import type { GradingInput, GradingProviderPort, ProviderGradeInput } from "./types.js";

describe("gradeAnswer", () => {
  it("validates provider output against the strict schema", async () => {
    const adapter: GradingProviderPort = {
      async grade(input: ProviderGradeInput) {
        return {
          status: "completed",
          score_awarded: 1,
          score_max: 2,
          marking_mode: input.gradingInput.questionItem.markingMode,
          rubric_breakdown: [],
          rejected_claims: [],
          missing_evidence: [],
          student_feedback: "Valid schema output.",
          weak_points: [],
          evidence_notes: [],
          confidence: 0.8,
          source_refs: [{ kind: "question", ref: "q-1" }],
          model: "fake",
          prompt_version: input.prompt.version,
          schema_version: input.prompt.outputSchemaVersion,
          input_hashes: input.gradingInput.inputHashes,
          estimated_cost: { provider: "fake", model: "fake", inputUnits: 1, outputUnits: 1, estimatedUsd: 0 },
          latency_ms: 1,
          metadata: {
            provider: "fake",
            prompt_id: input.prompt.id,
            prompt_hash: input.prompt.hash,
            output_token_limit: 1200,
            validation_passed: true
          }
        };
      }
    };

    const result = await gradeAnswer(validInput(), adapter);
    expect(result.metadata.validation_passed).toBe(true);
    expect(result.prompt_version).toBe("v1");
  });
});

function validInput(): GradingInput {
  return {
    subjectProfile: "physics_4ph1_1p",
    paperCode: "4PH1/1P",
    targetQuestion: "1",
    questionItem: {
      id: "q-1",
      questionNumber: "1",
      label: "Question 1",
      sourceFileHash: "q".repeat(64),
      selectedPages: [1],
      extractedText: "Question 1",
      markingMode: "science_point_marks",
      confidence: 0.8,
      ambiguityFlags: []
    },
    markSchemeItem: {
      id: "ms-1",
      questionNumber: "1",
      label: "MS 1",
      sourceFileHash: "m".repeat(64),
      selectedPages: [1],
      extractedText: "MS 1",
      markSchemeKind: "answers",
      confidence: 0.8,
      ambiguityFlags: []
    },
    answerEvidence: [
      {
        id: "answer-1",
        sourceFileHash: "a".repeat(64),
        fileName: "answer.jpg",
        mimeType: "image/jpeg",
        selectedPagesOrImages: ["answer.jpg"],
        renderedImages: ["answer.jpg"]
      }
    ],
    gradingOptions: {
      strictness: "standard",
      allowFollowThrough: true,
      requireWorking: false,
      language: "English",
      maxOutputTokens: 1200
    },
    inputHashes: {
      questionPaperHash: "q".repeat(64),
      markSchemeHash: "m".repeat(64),
      answerScanHashes: ["a".repeat(64)]
    }
  };
}
