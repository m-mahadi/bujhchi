import { matchQuestionsToMarkScheme, MATCHING_VERSION } from "./matching.js";
import { getSubjectProfile } from "./profiles.js";
import { PAPER_SEGMENTATION_VERSION, segmentMarkScheme, segmentQuestionPaper } from "./segmentation.js";
import { ocrDocumentSchema } from "./schemas.js";
import type { PaperSession, PreparePaperSessionInput } from "./types.js";

export const PAPER_SESSION_SCHEMA_VERSION = "paper-session.schema.v0.1";

export function preparePaperSession(input: PreparePaperSessionInput): PaperSession {
  const questionPaperOcr = ocrDocumentSchema.parse(input.questionPaperOcr);
  const markSchemeOcr = ocrDocumentSchema.parse(input.markSchemeOcr);
  const profile = getSubjectProfile(input.subjectProfile);
  const questions = segmentQuestionPaper(questionPaperOcr, input.subjectProfile);
  const markSchemeItems = segmentMarkScheme(markSchemeOcr, input.subjectProfile);
  const matches = matchQuestionsToMarkScheme(questions, markSchemeItems);

  return {
    id: input.id,
    subjectProfile: input.subjectProfile,
    paperCode: profile.paperCode,
    questionPaperHash: questionPaperOcr.fileHash,
    markSchemeHash: markSchemeOcr.fileHash,
    questionPaperOcr,
    markSchemeOcr,
    questions,
    markSchemeItems,
    matches,
    cache: {
      ocrCacheHits: Number(questionPaperOcr.cacheHit) + Number(markSchemeOcr.cacheHit),
      segmentationCacheHit: false
    },
    versions: {
      ocrModel: questionPaperOcr.model,
      paperSegmentation: PAPER_SEGMENTATION_VERSION,
      matching: MATCHING_VERSION,
      schema: PAPER_SESSION_SCHEMA_VERSION
    },
    createdAt: input.createdAt
  };
}
