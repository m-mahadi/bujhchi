import { assignments } from "@bujhchi/domain";
import { extractQuestionsFromPaper } from "@bujhchi/grading";
import {
  mistralOcrPdf,
  segmentMarkSchemesFromOcr,
  SEGMENT_MARK_SCHEMES_FROM_OCR_VERSION,
  segmentQuestionsFromOcr,
  SEGMENT_QUESTIONS_FROM_OCR_VERSION,
} from "@bujhchi/integrations";

import type { ServiceClient } from "../lib/supabase.js";
import {
  SELF_PRACTICE_MS_BUCKET,
  SELF_PRACTICE_QP_BUCKET,
  type ExtractFn,
} from "./types.js";

const COST_WARNING_THRESHOLD_PAISA = 100_000;

class SelfPracticeOcrError extends Error {
  readonly code: "MATERIAL_NOT_READY";
  constructor() {
    super("MATERIAL_NOT_READY");
    this.code = "MATERIAL_NOT_READY";
    this.name = "SelfPracticeOcrError";
  }
}

async function downloadPdf(
  supabase: ServiceClient,
  bucket: string,
  storagePath: string,
): Promise<Uint8Array> {
  const { data, error } = await supabase.storage.from(bucket).download(storagePath);
  // Never include the path/bucket in the thrown message (Block 20 §6).
  if (error || !data) {
    throw new SelfPracticeOcrError();
  }
  const arrayBuffer = await data.arrayBuffer();
  return new Uint8Array(arrayBuffer);
}

/**
 * Best-effort cost/observability record for an extraction provider call. Unlike
 * the assignment path (fail-closed audit), a self-practice setup must not fail
 * because an observability insert failed, so insert errors are logged and
 * swallowed. estimated_cost_micros stores the paisa estimate (cost_currency
 * bdt_paisa), not USD micros.
 */
async function recordExtractionCall(
  supabase: ServiceClient,
  studentId: string | null,
  call: assignments.MaterialExtractionAiCall,
): Promise<void> {
  const now = new Date().toISOString();
  const { error } = await supabase.from("ai_provider_calls").insert({
    feature: call.feature,
    status: call.status,
    provider: call.provider,
    model_id: call.model_id,
    input_token_count: call.input_token_count ?? null,
    output_token_count: call.output_token_count ?? null,
    estimated_cost_micros: Math.max(0, Math.round(call.estimated_cost_paisa)),
    cost_currency: "bdt_paisa",
    latency_ms: call.latency_ms ?? null,
    student_id: studentId,
    started_at: now,
    completed_at: now,
  });
  if (error) {
    console.warn(
      JSON.stringify({ level: "warn", at: "self_practice_record_ai_call", code: error.code ?? null }),
    );
  }
}

/**
 * Real extraction: downloads the student's uploaded PDFs, runs Mistral OCR, then
 * the deterministic local question/mark-scheme segmenters. Mini PDFs are NOT
 * cut — a self-practice student owns the whole question paper, so each question
 * references the original QP object with page pointers (still QP-only, never the
 * mark scheme).
 */
export function createRealExtractFn(
  supabase: ServiceClient,
  options: { mistralApiKey: string; studentId?: string | null },
): ExtractFn {
  const studentId = options.studentId ?? null;
  const deps: assignments.ExtractMaterialsDependencies = {
    perExtractionCostWarningThresholdPaisa: COST_WARNING_THRESHOLD_PAISA,
    async loadMaterialOcr(input) {
      const bucket =
        input.file_kind === "question_paper" ? SELF_PRACTICE_QP_BUCKET : SELF_PRACTICE_MS_BUCKET;
      const pdfBytes = await downloadPdf(supabase, bucket, input.storage_path);
      const ocr = await mistralOcrPdf({ pdfBytes, apiKey: options.mistralApiKey });
      return {
        file_kind: input.file_kind,
        page_count: ocr.page_count,
        pages: ocr.pages.map((page, index) => ({
          page_number: index + 1,
          markdown: page.markdown,
          source_pdf_page_number: index + 1,
        })),
        ocr_ai_call: {
          feature: "paper_structure_extraction",
          operation: "ocr",
          provider: "mistral",
          model_id: ocr.model,
          status: "succeeded",
          page_count: ocr.page_count,
          estimated_cost_paisa: ocr.estimated_cost_paisa,
          latency_ms: ocr.latency_ms,
        },
      };
    },
    async segmentQuestionStructure({ pages }) {
      const segmented = segmentQuestionsFromOcr({ pages });
      return {
        questions: segmented.questions,
        needs_review: segmented.needs_review,
        ai_call: {
          feature: "paper_structure_extraction",
          operation: "question_segmentation",
          provider: "local",
          model_id: SEGMENT_QUESTIONS_FROM_OCR_VERSION,
          status: "succeeded",
          page_count: pages.length,
          estimated_cost_paisa: 0,
        },
      };
    },
    async segmentMarkSchemeText({ pages, questions }) {
      const segmented = segmentMarkSchemesFromOcr({ pages, questions });
      return {
        mark_schemes: segmented.mark_schemes,
        needs_review: segmented.needs_review,
        ai_call: {
          feature: "paper_structure_extraction",
          operation: "mark_scheme_segmentation",
          provider: "local",
          model_id: SEGMENT_MARK_SCHEMES_FROM_OCR_VERSION,
          status: "succeeded",
          page_count: pages.length,
          estimated_cost_paisa: 0,
        },
      };
    },
    async cutQuestionContextPdf(request) {
      return request.documents.map((document) => ({
        storage_path: request.source_storage_path,
        source_file_kind: "question_paper" as const,
        page_numbers: [...document.page_numbers],
        regions: document.regions.map((region) => ({
          ...region,
          ...(region.clip ? { clip: { ...region.clip } } : {}),
        })),
        page_count: document.regions.length,
        mime_type: "application/pdf" as const,
      }));
    },
    async recordAiProviderCall(call) {
      await recordExtractionCall(supabase, studentId, call);
    },
  };

  return (input) => assignments.extractMaterials(input, deps);
}

/**
 * Real extraction via the multimodal Gemini provider (same Vertex auth as
 * grading). Downloads the student's QP + MS PDFs and reads them directly — no
 * separate OCR provider/key (Mistral) needed. A self-practice student owns the
 * whole paper, so each question's context_document references the original QP by
 * page numbers (no mini-PDF cutting), staying QP-only (never the mark scheme).
 */
export function createGeminiExtractFn(supabase: ServiceClient): ExtractFn {
  return async (input) => {
    // Trial sessions keep only the first 2 questions, so cap extraction to a few
    // questions — far less model output, far lower latency than the whole paper.
    const { data: session } = await supabase
      .from("self_practice_sessions")
      .select("funding_type")
      .eq("id", input.assignment_id)
      .maybeSingle();
    const maxQuestions = session?.funding_type === "trial" ? 3 : undefined;

    const [questionPaperPdf, markSchemePdf] = await Promise.all([
      downloadPdf(supabase, SELF_PRACTICE_QP_BUCKET, input.question_paper_storage_path),
      downloadPdf(supabase, SELF_PRACTICE_MS_BUCKET, input.mark_scheme_storage_path),
    ]);

    const extracted = await extractQuestionsFromPaper({
      questionPaperPdf,
      markSchemePdf,
      maxQuestions,
    });

    const questions: assignments.ExtractedQuestion[] = extracted.questions.map((q) => {
      const pages = q.context_page_numbers.length > 0 ? q.context_page_numbers : [1];
      const regions = pages.map((page) => ({ page_number: page, kind: "question" as const }));
      return {
        display_order: q.display_order,
        question_number: q.question_number,
        context_text: null,
        question_text: q.question_text,
        max_marks: q.max_marks,
        raw_page_numbers: [...pages],
        context_page_numbers: [...pages],
        context_regions: regions,
        context_document: {
          storage_path: input.question_paper_storage_path,
          source_file_kind: "question_paper" as const,
          page_numbers: [...pages],
          regions,
          page_count: pages.length,
          mime_type: "application/pdf" as const,
        },
        mark_scheme_text: q.mark_scheme_text,
      };
    });

    return {
      assignment_id: input.assignment_id,
      questions,
      needs_review: false,
      pages_processed: questions.length,
      estimated_cost_paisa: 0,
    };
  };
}

/**
 * Deterministic offline fallback used when no provider credentials are present
 * (local / CI). Produces three fixed questions so the full setup pipeline —
 * including the trial two-question cap — runs hermetically.
 */
export function createFakeExtractFn(): ExtractFn {
  return async (input) => {
    const questions: assignments.ExtractedQuestion[] = [1, 2, 3].map((n) => ({
      display_order: n,
      question_number: String(n),
      context_text: null,
      question_text: `Sample question ${n}`,
      max_marks: 5,
      raw_page_numbers: [n],
      context_page_numbers: [n],
      context_regions: [{ page_number: n, kind: "question" as const }],
      context_document: {
        storage_path: input.question_paper_storage_path,
        source_file_kind: "question_paper" as const,
        page_numbers: [n],
        regions: [{ page_number: n, kind: "question" as const }],
        page_count: 1,
        mime_type: "application/pdf" as const,
      },
      mark_scheme_text: `Mark scheme for question ${n}.`,
    }));

    return {
      assignment_id: input.assignment_id,
      questions,
      needs_review: false,
      pages_processed: 3,
      estimated_cost_paisa: 0,
    };
  };
}
