import { describe, expect, it } from "vitest";
import { FakeGradingProvider } from "./grading/fake-grading-provider.js";
import { FakeOcrProvider } from "./ocr/fake-ocr-provider.js";

describe("prototype adapters", () => {
  it("fake OCR produces cacheable normalized pages", async () => {
    const ocr = await new FakeOcrProvider().ocr({
      filePath: "unused.pdf",
      fileName: "4ph1-1p-que-20240523.pdf",
      fileHash: "a".repeat(64),
      mimeType: "application/pdf"
    });
    expect(ocr.pages.length).toBe(36);
    expect(ocr.provider).toBe("fake");
  });

  it("fake grading adapter returns strict result metadata", async () => {
    const adapter = new FakeGradingProvider();
    const result = await adapter.grade({
      prompt: {
        id: "science-point-marks.v1",
        version: "v1",
        template: "Return JSON",
        outputSchemaVersion: "grading-output.schema.v0.1",
        hash: "b".repeat(64)
      },
      gradingInput: {
        subjectProfile: "physics_4ph1_1p",
        paperCode: "4PH1/1P",
        targetQuestion: "1",
        questionItem: {
          id: "q-1",
          questionNumber: "1",
          label: "Question 1",
          sourceFileHash: "a".repeat(64),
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
          sourceFileHash: "c".repeat(64),
          selectedPages: [1],
          extractedText: "MS 1",
          markSchemeKind: "answers",
          confidence: 0.8,
          ambiguityFlags: []
        },
        answerEvidence: [
          {
            id: "answer-1",
            sourceFileHash: "d".repeat(64),
            fileName: "answer.png",
            mimeType: "image/png",
            selectedPagesOrImages: ["answer.png"],
            renderedImages: ["answer.png"]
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
          questionPaperHash: "a".repeat(64),
          markSchemeHash: "c".repeat(64),
          answerScanHashes: ["d".repeat(64)]
        }
      }
    });
    expect(result.metadata.validation_passed).toBe(true);
    expect(result.estimated_cost.estimatedUsd).toBe(0);
  });
});
