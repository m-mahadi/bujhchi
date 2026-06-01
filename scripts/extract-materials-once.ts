import * as dotenv from "dotenv";
import { execFileSync } from "node:child_process";
import { readFileSync, rmSync } from "node:fs";
import * as path from "node:path";

import {
  extractMaterials,
  type MaterialExtractionAiCall,
} from "../packages/domain/src/assignments/index";
import {
  mistralOcrPdf,
  segmentMarkSchemesFromOcr,
  SEGMENT_MARK_SCHEMES_FROM_OCR_VERSION,
  segmentQuestionsFromOcr,
  SEGMENT_QUESTIONS_FROM_OCR_VERSION,
} from "../packages/integrations/src/index";

dotenv.config({ quiet: true });
dotenv.config({ path: path.resolve(process.cwd(), ".env.local"), override: true, quiet: true });

const repoRoot = process.cwd();
const assignmentId = "11111111-1111-4111-8111-111111111111";

type PdfSubset = {
  pdf_path: string;
  page_count: number;
  source_page_numbers: number[];
};

async function main(): Promise<void> {
  const mistralApiKey = process.env.MISTRAL_API_KEY;
  if (!mistralApiKey) {
    throw new Error("MISTRAL_API_KEY is required for Mistral OCR extraction.");
  }

  const qpPdf = path.resolve(
    repoRoot,
    process.argv[2] ?? "reference/past-papers/4eb1-01-que-20240524.pdf",
  );
  const msPdf = path.resolve(
    repoRoot,
    process.argv[3] ?? "reference/past-papers/4eb1-01-rms-20240822.pdf",
  );
  const qpPages = process.argv[4] ?? "2";
  const msPages = process.argv[5] ?? "5";

  const qpSubset = extractPdfSubset(qpPdf, qpPages);
  const msSubset = extractPdfSubset(msPdf, msPages);

  const auditCalls: MaterialExtractionAiCall[] = [];
  const startedAt = Date.now();

  try {
    const result = await extractMaterials(
      {
        assignment_id: assignmentId,
        question_paper_storage_path: "local/demo/question-paper.pdf",
        mark_scheme_storage_path: "local/demo/mark-scheme.pdf",
      },
      {
        perExtractionCostWarningThresholdPaisa: 100_000,
        async loadMaterialOcr(input) {
          const subset = input.file_kind === "question_paper" ? qpSubset : msSubset;
          const pdfBytes = readFileSync(subset.pdf_path);
          const ocr = await mistralOcrPdf({ pdfBytes, apiKey: mistralApiKey });

          return {
            file_kind: input.file_kind,
            page_count: ocr.page_count,
            pages: ocr.pages.map((page, index) => ({
              page_number: index + 1,
              markdown: page.markdown,
              source_pdf_page_number: subset.source_page_numbers[index] ?? index + 1,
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
            storage_path: `local/demo/question-paper/derived/q-${document.display_order}.pdf`,
            source_file_kind: "question_paper",
            page_numbers: [...document.page_numbers],
            regions: document.regions.map((region) => ({
              ...region,
              ...(region.clip ? { clip: { ...region.clip } } : {}),
            })),
            page_count: document.regions.length,
            mime_type: "application/pdf",
          }));
        },
        async recordAiProviderCall(call) {
          auditCalls.push({ ...call });
        },
      },
    );

    const elapsedMs = Date.now() - startedAt;
    process.stdout.write(
      JSON.stringify(
        {
          pipeline: "mistral-ocr + local-segmentation",
          source: {
            question_paper: { pdf: qpPdf, pages: qpPages },
            mark_scheme: { pdf: msPdf, pages: msPages },
          },
          result,
          audit_calls: auditCalls,
          elapsed_ms: elapsedMs,
        },
        null,
        2,
      ),
    );
    process.stdout.write("\n");
  } finally {
    rmSync(qpSubset.pdf_path, { force: true });
    rmSync(msSubset.pdf_path, { force: true });
  }
}

function extractPdfSubset(pdfPath: string, pages: string): PdfSubset {
  const raw = execFileSync(
    "py",
    [
      path.resolve(repoRoot, "scripts/extract-pdf-pages.py"),
      "--pdf",
      pdfPath,
      "--pages",
      pages,
    ],
    { encoding: "utf8" },
  );
  return JSON.parse(raw) as PdfSubset;
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
