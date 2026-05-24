import type { CostEstimate, MarkSchemeItem, MarkingMode, QuestionItem, SubjectProfileId } from "../paper-processing/types.js";

export type GradeStatus = "completed" | "input_unreadable" | "invalid_input" | "system_failed" | "needs_human_review";

export interface AnswerEvidenceItem {
  id: string;
  sourceFileHash: string;
  fileName: string;
  mimeType: string;
  selectedPagesOrImages: string[];
  renderedImages: string[];
  extractedTextIfAny?: string;
}

export interface GradingOptions {
  strictness: "standard" | "strict" | "lenient";
  allowFollowThrough: boolean;
  requireWorking: boolean;
  language: string;
  maxOutputTokens: number;
}

export interface GradingInput {
  subjectProfile: SubjectProfileId;
  paperCode: string;
  targetQuestion: string;
  questionItem: QuestionItem;
  markSchemeItem: MarkSchemeItem;
  answerEvidence: AnswerEvidenceItem[];
  gradingOptions: GradingOptions;
  inputHashes: {
    questionPaperHash: string;
    markSchemeHash: string;
    answerScanHashes: string[];
  };
}

export interface RubricBreakdownItem {
  mark_id: string;
  mark_type: "M" | "A" | "B" | "point" | "level" | "holistic" | "unknown";
  max_marks: number;
  awarded_marks: number;
  reason: string;
  evidence_refs: string[];
  uncertainty: "low" | "medium" | "high";
  follow_through_from?: string;
}

export interface SourceRef {
  kind: "question" | "mark_scheme" | "answer";
  ref: string;
}

export interface GradeAnswerResult {
  status: GradeStatus;
  score_awarded: number;
  score_max: number;
  marking_mode: MarkingMode;
  rubric_breakdown: RubricBreakdownItem[];
  rejected_claims: string[];
  missing_evidence: string[];
  student_feedback: string;
  weak_points: string[];
  evidence_notes: string[];
  confidence: number;
  needs_human_review_reason?: string;
  source_refs: SourceRef[];
  model: string;
  prompt_version: string;
  schema_version: string;
  input_hashes: GradingInput["inputHashes"];
  estimated_cost: CostEstimate;
  latency_ms: number;
  metadata: {
    provider: string;
    prompt_id: string;
    prompt_hash: string;
    output_token_limit: number;
    validation_passed: boolean;
  };
}

export interface ProviderGradeInput {
  prompt: {
    id: string;
    version: string;
    template: string;
    outputSchemaVersion: string;
    hash: string;
  };
  gradingInput: GradingInput;
}

export interface GradingProviderPort {
  grade(input: ProviderGradeInput): Promise<unknown>;
}
