export interface SubjectProfile {
  id: string;
  label: string;
  paperCode: string;
  totalMarks: number;
  commonMarkingModes: string[];
  knownExtractionRisks: string[];
}

export interface PickedFile {
  uri: string;
  name: string;
  mimeType: string;
}

export interface QuestionItem {
  id: string;
  questionNumber: string;
  label: string;
  selectedPages: number[];
  extractedText: string;
  markingMode: string;
  confidence: number;
  ambiguityFlags: string[];
}

export interface MatchItem {
  questionItemId: string;
  markSchemeItemId?: string;
  confidence: number;
  ambiguityFlags: string[];
}

export interface PaperSession {
  id: string;
  subjectProfile: string;
  paperCode: string;
  questions: QuestionItem[];
  matches: MatchItem[];
  cache: {
    ocrCacheHits: number;
    segmentationCacheHit: boolean;
  };
  questionPaperOcr: { provider: string; latencyMs: number; cost: { estimatedUsd: number } };
  markSchemeOcr: { provider: string; latencyMs: number; cost: { estimatedUsd: number } };
}

export interface DraftScan {
  id: string;
  uri: string;
  name: string;
  mimeType: string;
}

export interface GradeRun {
  id: string;
  createdAt: string;
  result: {
    status: string;
    score_awarded: number;
    score_max: number;
    student_feedback: string;
    weak_points: string[];
    evidence_notes: string[];
    confidence: number;
    model: string;
    prompt_version: string;
    schema_version: string;
    estimated_cost: { estimatedUsd: number; provider: string; model: string; notes?: string[] };
    latency_ms: number;
  };
}
