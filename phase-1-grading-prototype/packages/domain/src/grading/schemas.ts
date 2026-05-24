import { z } from "zod";
import { costEstimateSchema, markingModeSchema, markSchemeItemSchema, questionItemSchema, subjectProfileIdSchema } from "../paper-processing/schemas.js";

export const answerEvidenceItemSchema = z.object({
  id: z.string().min(1),
  sourceFileHash: z.string().min(16),
  fileName: z.string().min(1),
  mimeType: z.string().min(1),
  selectedPagesOrImages: z.array(z.string()).min(1),
  renderedImages: z.array(z.string()).min(1),
  extractedTextIfAny: z.string().optional()
});

export const gradingOptionsSchema = z.object({
  strictness: z.enum(["standard", "strict", "lenient"]),
  allowFollowThrough: z.boolean(),
  requireWorking: z.boolean(),
  language: z.string().min(1),
  maxOutputTokens: z.number().int().positive().max(4096)
});

export const rubricBreakdownItemSchema = z.object({
  mark_id: z.string().min(1),
  mark_type: z.enum(["M", "A", "B", "point", "level", "holistic", "unknown"]),
  max_marks: z.number().nonnegative(),
  awarded_marks: z.number().nonnegative(),
  reason: z.string().min(1),
  evidence_refs: z.array(z.string()),
  uncertainty: z.enum(["low", "medium", "high"]),
  follow_through_from: z.string().optional()
});

export const sourceRefSchema = z.object({
  kind: z.enum(["question", "mark_scheme", "answer"]),
  ref: z.string().min(1)
});

export const gradingInputSchema = z.object({
  subjectProfile: subjectProfileIdSchema,
  paperCode: z.string().min(1),
  targetQuestion: z.string().min(1),
  questionItem: questionItemSchema,
  markSchemeItem: markSchemeItemSchema,
  answerEvidence: z.array(answerEvidenceItemSchema).min(1),
  gradingOptions: gradingOptionsSchema,
  inputHashes: z.object({
    questionPaperHash: z.string().min(16),
    markSchemeHash: z.string().min(16),
    answerScanHashes: z.array(z.string().min(16)).min(1)
  })
});

export const gradeAnswerResultSchema = z.object({
  status: z.enum(["completed", "input_unreadable", "invalid_input", "system_failed", "needs_human_review"]),
  score_awarded: z.number().nonnegative(),
  score_max: z.number().positive(),
  marking_mode: markingModeSchema,
  rubric_breakdown: z.array(rubricBreakdownItemSchema),
  rejected_claims: z.array(z.string()),
  missing_evidence: z.array(z.string()),
  student_feedback: z.string(),
  weak_points: z.array(z.string()),
  evidence_notes: z.array(z.string()),
  confidence: z.number().min(0).max(1),
  needs_human_review_reason: z.string().optional(),
  source_refs: z.array(sourceRefSchema),
  model: z.string().min(1),
  prompt_version: z.string().min(1),
  schema_version: z.string().min(1),
  input_hashes: z.object({
    questionPaperHash: z.string().min(16),
    markSchemeHash: z.string().min(16),
    answerScanHashes: z.array(z.string().min(16)).min(1)
  }),
  estimated_cost: costEstimateSchema,
  latency_ms: z.number().int().nonnegative(),
  metadata: z.object({
    provider: z.string().min(1),
    prompt_id: z.string().min(1),
    prompt_hash: z.string().min(16),
    output_token_limit: z.number().int().positive(),
    validation_passed: z.boolean()
  })
}).strict();
