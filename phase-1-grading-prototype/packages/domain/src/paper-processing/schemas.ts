import { z } from "zod";

export const subjectProfileIdSchema = z.enum([
  "bangla_4ba0_paper1",
  "english_4eb1_paper1",
  "maths_b_4mb1_paper1",
  "physics_4ph1_1p",
  "further_pure_4pm1_paper1"
]);

export const markingModeSchema = z.enum([
  "exact_short_answer",
  "levels_based_response",
  "math_method_marks",
  "science_point_marks",
  "unclassified_manual_review"
]);

export const costEstimateSchema = z.object({
  provider: z.string(),
  model: z.string(),
  inputUnits: z.number().nonnegative(),
  outputUnits: z.number().nonnegative(),
  estimatedUsd: z.number().nonnegative(),
  notes: z.array(z.string()).optional()
});

export const ocrPageSchema = z.object({
  pageNumber: z.number().int().positive(),
  markdown: z.string(),
  text: z.string().optional(),
  images: z.array(z.string()).optional(),
  confidence: z.number().min(0).max(1).optional(),
  warnings: z.array(z.string()).optional()
});

export const ocrDocumentSchema = z.object({
  fileHash: z.string().min(16),
  fileName: z.string().min(1),
  model: z.string().min(1),
  provider: z.enum(["fake", "mistral"]),
  pages: z.array(ocrPageSchema).min(1),
  cost: costEstimateSchema,
  latencyMs: z.number().int().nonnegative(),
  cacheHit: z.boolean()
});

export const questionItemSchema = z.object({
  id: z.string().min(1),
  questionNumber: z.string().min(1),
  label: z.string().min(1),
  sourceFileHash: z.string().min(16),
  selectedPages: z.array(z.number().int().positive()).min(1),
  extractedText: z.string(),
  markingMode: markingModeSchema,
  maxMarks: z.number().positive().optional(),
  confidence: z.number().min(0).max(1),
  ambiguityFlags: z.array(z.string())
});

export const markSchemeItemSchema = z.object({
  id: z.string().min(1),
  questionNumber: z.string().min(1),
  label: z.string().min(1),
  sourceFileHash: z.string().min(16),
  selectedPages: z.array(z.number().int().positive()).min(1),
  extractedText: z.string(),
  markSchemeKind: z.enum(["answers", "rubric", "levels", "mixed", "unknown"]),
  maxMarks: z.number().positive().optional(),
  confidence: z.number().min(0).max(1),
  ambiguityFlags: z.array(z.string())
});

export const questionMarkSchemeMatchSchema = z.object({
  questionItemId: z.string().min(1),
  markSchemeItemId: z.string().min(1).optional(),
  confidence: z.number().min(0).max(1),
  ambiguityFlags: z.array(z.string())
});
