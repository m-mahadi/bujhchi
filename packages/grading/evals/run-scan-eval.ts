import * as dotenv from "dotenv";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import * as path from "node:path";

import type { GradeResult, GradingContext } from "@bujhchi/types";

import { ACTIVE_PROMPT_VERSION, getPrompt } from "../src/index.ts";
import { gradeWithProvider } from "../src/grade.ts";
import { createVertexGeminiProvider } from "../src/provider.ts";
import { scoreReport, type GoldCase, type ReportCaseResult } from "./score.ts";

dotenv.config({ quiet: true });
dotenv.config({ path: path.resolve(process.cwd(), ".env.local"), override: true, quiet: true });

interface ScanEvalContext {
  case_id: string;
  source_eval_labels: string[];
  subject_paper: string;
  question_ref: string;
  max_marks: number;
  grading_scope: string;
  notes: string;
  image_paths: string[];
  question_text: string;
  mark_scheme_text: string;
}

interface ContextFile {
  contexts: ScanEvalContext[];
}

const reportsDir = path.resolve(
  process.cwd(),
  "packages/grading/evals/reports",
);
const contextsPath = path.join(
  reportsDir,
  "block06-scan-contexts-2026-05-25.json",
);

async function main(): Promise<void> {
  const args = new Set(process.argv.slice(2));
  const requestedCases = valueAfter("--cases")
    ?.split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  const runAll = args.has("--all");
  const suffix = valueAfter("--suffix") ?? "updated";
  const promptVersion =
    valueAfter("--prompt-version") ??
    process.env.BLOCK06_PROMPT_VERSION ??
    ACTIVE_PROMPT_VERSION;
  // Resolve through the registry so the runner never grades with an
  // unregistered prompt; throws on an unknown version.
  getPrompt(promptVersion);
  const modelId =
    valueAfter("--model") ??
    process.env.BLOCK06_GEMINI_MODEL ??
    "gemini-3.1-flash-lite";

  if (!runAll && (!requestedCases || requestedCases.length === 0)) {
    throw new Error("Use --all or --cases case-id,case-id.");
  }

  const contextFile = JSON.parse(
    readFileSync(contextsPath, "utf8"),
  ) as ContextFile;
  const selected = runAll
    ? contextFile.contexts
    : contextFile.contexts.filter((ctx) => requestedCases?.includes(ctx.case_id));

  if (selected.length === 0) {
    throw new Error("No matching scan eval cases selected.");
  }

  const startedAt = new Date().toISOString();
  const results = [];
  const provider = createVertexGeminiProvider({
    projectId: valueAfter("--project") ?? process.env.VERTEX_PROJECT_ID ?? "bujhchi",
    location: valueAfter("--location") ?? process.env.VERTEX_LOCATION ?? "us-central1",
    defaultModel: modelId,
    fallbackModel: modelId,
    maxOutputTokens: Number(process.env.BLOCK06_GEMINI_MAX_OUTPUT_TOKENS ?? 20_000),
  });
  for (const scanCase of selected) {
    const answerImages = scanCase.image_paths.map((imagePath) => {
      if (!existsSync(imagePath)) {
        throw new Error(`Missing image for ${scanCase.case_id}: ${imagePath}`);
      }
      return readFileSync(imagePath);
    });
    const gradingContext: GradingContext = {
      question_text: scanCase.question_text,
      question_max_marks: scanCase.max_marks,
      mark_scheme_text: scanCase.mark_scheme_text,
      answer_images: answerImages,
      prompt_version: promptVersion,
      model_id: modelId,
    };
    const result = await gradeWithProvider(gradingContext, provider);
    results.push(flattenResult(scanCase, result, modelId));
    process.stderr.write(
      `${scanCase.case_id}: ${result.marks_awarded}/${result.max_marks} ${result.outcome_type}\n`,
    );
  }

  const output = {
    started_at: startedAt,
    finished_at: new Date().toISOString(),
    model_requested: modelId,
    prompt_version: promptVersion,
    total_cases: results.length,
    outcomes: countBy(results.map((result) => result.outcome_type)),
    results,
  };
  const outPath = path.join(
    reportsDir,
    `block06-real-eval-${modelId.replace(/[^\w.-]+/g, "-")}-${suffix}.json`,
  );
  writeFileSync(outPath, `${JSON.stringify(output, null, 2)}\n`, "utf8");
  process.stdout.write(`${outPath}\n`);

  writeGateReport(promptVersion, modelId, results);
}

interface GoldFile {
  min_pass_rate: number;
  cases: GoldCase[];
}

function writeGateReport(
  promptVersion: string,
  modelId: string,
  results: Array<Record<string, unknown>>,
): void {
  const goldPath = path.resolve(
    process.cwd(),
    "packages/grading/evals/gold/block-06-gold-v1.json",
  );
  const gold = JSON.parse(readFileSync(goldPath, "utf8")) as GoldFile;

  const reportResults: ReportCaseResult[] = results.map((result) => ({
    case_id: String(result.case_id),
    marks_awarded: Number(result.marks_awarded),
    max_marks: Number(result.max_marks),
    outcome_type: String(result.outcome_type),
    tags: Array.isArray(result.tags) ? (result.tags as string[]) : [],
  }));

  const scored = scoreReport(reportResults, gold);

  const gateReport = {
    prompt_version: promptVersion,
    prompt_fingerprint: getPrompt(promptVersion).fingerprint,
    model_id: modelId,
    generated_at: new Date().toISOString(),
    min_pass_rate: gold.min_pass_rate,
    total: scored.total,
    passed: scored.passed,
    pass_rate: scored.pass_rate,
    results: reportResults,
  };

  const gateDir = path.resolve(process.cwd(), "packages/grading/evals/gate");
  if (!existsSync(gateDir)) {
    mkdirSync(gateDir, { recursive: true });
  }
  const gatePath = path.join(gateDir, `${promptVersion}.json`);
  writeFileSync(gatePath, `${JSON.stringify(gateReport, null, 2)}\n`, "utf8");
  process.stdout.write(`${gatePath}\n`);
}

function flattenResult(
  scanCase: ScanEvalContext,
  result: GradeResult,
  modelRequested: string,
): Record<string, unknown> {
  const raw =
    result.raw_model_output &&
    typeof result.raw_model_output === "object" &&
    !Array.isArray(result.raw_model_output)
      ? (result.raw_model_output as Record<string, unknown>)
      : {};
  const parsedRaw =
    raw.parsed_raw_model_output &&
    typeof raw.parsed_raw_model_output === "object" &&
    !Array.isArray(raw.parsed_raw_model_output)
      ? (raw.parsed_raw_model_output as Record<string, unknown>)
      : {};

  return {
    case_id: scanCase.case_id,
    source_eval_labels: scanCase.source_eval_labels,
    subject_paper: scanCase.subject_paper,
    question_ref: scanCase.question_ref,
    max_marks: scanCase.max_marks,
    grading_scope: scanCase.grading_scope,
    notes: scanCase.notes,
    model_requested: modelRequested,
    model_used: raw.model ?? modelRequested,
    outcome_type: result.outcome_type,
    marks_awarded: result.marks_awarded,
    confidence_score: result.confidence_score,
    feedback_student: result.feedback_student,
    feedback_teacher: result.feedback_teacher,
    tags: result.tags,
    subpart_breakdown: result.subpart_breakdown,
    transcription: parsedRaw.transcription ?? null,
    confidence_notes: parsedRaw.confidence_notes ?? null,
    usage_metadata: raw.usage_metadata ?? null,
    latency_ms: raw.latency_ms ?? null,
    image_paths: scanCase.image_paths,
    raw_model_output: result.raw_model_output,
  };
}

function countBy(values: string[]): Record<string, number> {
  return values.reduce<Record<string, number>>((counts, value) => {
    counts[value] = (counts[value] ?? 0) + 1;
    return counts;
  }, {});
}

function valueAfter(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  if (index === -1) return undefined;
  return process.argv[index + 1];
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.stack ?? error.message : String(error);
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
});
