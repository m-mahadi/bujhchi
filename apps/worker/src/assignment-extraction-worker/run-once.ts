import { pathToFileURL } from "node:url";

import type { Json } from "@bujhchi/db";
import { assessPaperMatch, extractQuestionsFromPaper } from "@bujhchi/grading";

import { createServiceClient } from "../lib/supabase.js";
import {
  ASSIGNMENT_MS_BUCKET,
  ASSIGNMENT_QP_BUCKET,
  MAX_ASSIGNMENTS_PER_RUN,
  type AssignmentExtractFn,
  type AssignmentExtractionDeps,
  type AssignmentExtractionRunOnceSummary,
} from "./types.js";

const defaultExtract: AssignmentExtractFn = (input) =>
  extractQuestionsFromPaper({
    questionPaperPdf: input.questionPaperPdf,
    markSchemePdf: input.markSchemePdf,
  });

async function downloadPdf(
  supabase: AssignmentExtractionDeps["supabase"],
  bucket: string,
  storagePath: string,
): Promise<Uint8Array> {
  const { data, error } = await supabase.storage.from(bucket).download(storagePath);
  // Never include the path/bucket in the thrown message (Block 20 §6).
  if (error || !data) {
    throw new Error("MATERIAL_DOWNLOAD_FAILED");
  }
  return new Uint8Array(await data.arrayBuffer());
}

/**
 * Status-driven extraction worker (no pgmq queue, no migration): claims
 * assignments stuck at `extraction_status = 'extracting'` with both materials
 * uploaded, OCRs the QP + MS into structured questions via the existing Gemini
 * provider, and writes `draft_extraction` + `extraction_status = 'extracted'`.
 * On any failure the assignment is marked `failed` (never left mid-flight).
 * The update is guarded on the still-`extracting` status so it is safe to re-run.
 */
export async function runAssignmentExtractionWorkerOnce(
  overrides: Partial<AssignmentExtractionDeps> = {},
): Promise<AssignmentExtractionRunOnceSummary> {
  const supabase = overrides.supabase ?? createServiceClient();
  const extract = overrides.extract ?? defaultExtract;

  const summary: AssignmentExtractionRunOnceSummary = {
    picked: 0,
    extracted: 0,
    failed: 0,
  };

  const { data: rows, error } = await supabase
    .from("assignments")
    .select("id, qp_storage_path, ms_storage_path")
    .eq("extraction_status", "extracting")
    .not("qp_storage_path", "is", null)
    .not("ms_storage_path", "is", null)
    .order("updated_at", { ascending: true })
    .limit(MAX_ASSIGNMENTS_PER_RUN);

  if (error || !rows) {
    return summary;
  }

  for (const row of rows) {
    const qpPath = row.qp_storage_path;
    const msPath = row.ms_storage_path;
    if (!qpPath || !msPath) {
      continue;
    }
    summary.picked += 1;

    try {
      const [questionPaperPdf, markSchemePdf] = await Promise.all([
        downloadPdf(supabase, ASSIGNMENT_QP_BUCKET, qpPath),
        downloadPdf(supabase, ASSIGNMENT_MS_BUCKET, msPath),
      ]);

      const result = await extract({ questionPaperPdf, markSchemePdf });

      // Verdict on whether the mark scheme actually matches this question paper.
      // Carried in draft_extraction so the teacher review surface can warn and
      // require an explicit override before a mismatched pair is delivered.
      const match_assessment = assessPaperMatch({
        qpPaperCode: result.qp_paper_code,
        msPaperCode: result.ms_paper_code,
        questions: result.questions,
      });

      const { error: updateError } = await supabase
        .from("assignments")
        .update({
          extraction_status: "extracted",
          draft_extraction: {
            questions: result.questions,
            match_assessment,
          } as unknown as Json,
        })
        .eq("id", row.id)
        .eq("extraction_status", "extracting");

      if (updateError) {
        summary.failed += 1;
        continue;
      }
      summary.extracted += 1;
    } catch (error) {
      // Persist a compact failure reason so a stuck/failed extraction is
      // diagnosable without worker-host log access. Lives under a non-`questions`
      // key so the review surface still reads zero questions.
      const reason = {
        name: error instanceof Error ? error.name : "UnknownError",
        message: (error instanceof Error ? error.message : String(error)).slice(0, 800),
        at: new Date().toISOString(),
      };
      console.error(
        JSON.stringify({ level: "error", step: "assignment_extraction", ...reason }),
      );
      await supabase
        .from("assignments")
        .update({
          extraction_status: "failed",
          draft_extraction: { questions: [], extraction_error: reason } as unknown as Json,
        })
        .eq("id", row.id)
        .eq("extraction_status", "extracting");
      summary.failed += 1;
    }
  }

  return summary;
}

async function main(): Promise<void> {
  const summary = await runAssignmentExtractionWorkerOnce();
  console.log(JSON.stringify(summary));
  process.exit(0);
}

const isMain =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMain) {
  main().catch((error) => {
    console.error(
      JSON.stringify({
        level: "fatal",
        at: "assignment-extraction-worker",
        error: error instanceof Error ? error.name : "UnknownError",
      }),
    );
    process.exit(1);
  });
}
