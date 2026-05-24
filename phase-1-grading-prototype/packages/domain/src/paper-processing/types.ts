export type SubjectProfileId =
  | "bangla_4ba0_paper1"
  | "english_4eb1_paper1"
  | "maths_b_4mb1_paper1"
  | "physics_4ph1_1p"
  | "further_pure_4pm1_paper1";

export type MarkingMode =
  | "exact_short_answer"
  | "levels_based_response"
  | "math_method_marks"
  | "science_point_marks"
  | "unclassified_manual_review";

export interface SubjectProfile {
  id: SubjectProfileId;
  label: string;
  paperCode: string;
  expectedLanguage: string;
  totalMarks: number;
  commonMarkingModes: MarkingMode[];
  sourceBookletContextMayBeNeeded: boolean;
  diagramsOrFormulaeCommon: boolean;
  methodMarksMatter: boolean;
  exactAnswersAndRoundingMatter: boolean;
  knownExtractionRisks: string[];
}

export interface OcrPage {
  pageNumber: number;
  markdown: string;
  text?: string;
  images?: string[];
  confidence?: number;
  warnings?: string[];
}

export interface OcrDocument {
  fileHash: string;
  fileName: string;
  model: string;
  provider: "fake" | "mistral";
  pages: OcrPage[];
  cost: CostEstimate;
  latencyMs: number;
  cacheHit: boolean;
}

export interface CostEstimate {
  provider: string;
  model: string;
  inputUnits: number;
  outputUnits: number;
  estimatedUsd: number;
  notes?: string[];
}

export interface QuestionItem {
  id: string;
  questionNumber: string;
  label: string;
  sourceFileHash: string;
  selectedPages: number[];
  extractedText: string;
  markingMode: MarkingMode;
  maxMarks?: number;
  confidence: number;
  ambiguityFlags: string[];
}

export interface MarkSchemeItem {
  id: string;
  questionNumber: string;
  label: string;
  sourceFileHash: string;
  selectedPages: number[];
  extractedText: string;
  markSchemeKind: "answers" | "rubric" | "levels" | "mixed" | "unknown";
  maxMarks?: number;
  confidence: number;
  ambiguityFlags: string[];
}

export interface QuestionMarkSchemeMatch {
  questionItemId: string;
  markSchemeItemId?: string;
  confidence: number;
  ambiguityFlags: string[];
}

export interface PaperSession {
  id: string;
  subjectProfile: SubjectProfileId;
  paperCode: string;
  questionPaperHash: string;
  markSchemeHash: string;
  questionPaperOcr: OcrDocument;
  markSchemeOcr: OcrDocument;
  questions: QuestionItem[];
  markSchemeItems: MarkSchemeItem[];
  matches: QuestionMarkSchemeMatch[];
  cache: {
    ocrCacheHits: number;
    segmentationCacheHit: boolean;
  };
  versions: {
    ocrModel: string;
    paperSegmentation: string;
    matching: string;
    schema: string;
  };
  createdAt: string;
}

export interface PreparePaperSessionInput {
  id: string;
  subjectProfile: SubjectProfileId;
  questionPaperOcr: OcrDocument;
  markSchemeOcr: OcrDocument;
  createdAt: string;
}
