export type OutcomeType =
  | "graded"
  | "blank"
  | "input_unreadable"
  | "system_failure";

export interface SubpartResult {
  label: string;
  marks_awarded: number;
  max_marks: number;
  comment: string;
}

export interface GradingContext {
  question_text: string;
  question_max_marks: number;
  mark_scheme_text: string;
  answer_images: Buffer[];
  prompt_version: string;
  model_id: string;
}

export interface GradeResult {
  outcome_type: OutcomeType;
  marks_awarded: number;
  max_marks: number;
  feedback_student: string;
  feedback_teacher: string;
  tags: string[];
  subpart_breakdown: SubpartResult[];
  raw_model_output: unknown;
  confidence_score: number;
}

export type Grader = (ctx: GradingContext) => Promise<GradeResult>;
