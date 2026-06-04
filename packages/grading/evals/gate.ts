import { readFileSync } from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

import { ACTIVE_PROMPT_VERSION, getPrompt } from "../src/index";
import {
  scoreReport,
  type GoldCase,
  type ReportCaseResult,
} from "./score";

export interface GateInput {
  goldPath: string;
  reportPath: string;
  activeVersion: string;
  /** Fingerprint of the active prompt (from the registry). The report must
   * carry a matching `prompt_fingerprint`. */
  activeFingerprint: string;
}

export interface GateOutcome {
  ok: boolean;
  pass_rate: number;
  passed: number;
  total: number;
  failures: string[];
}

interface GoldFile {
  prompt_version: string;
  model_id: string;
  min_pass_rate: number;
  cases: GoldCase[];
}

interface ReportFile {
  prompt_version: string;
  prompt_fingerprint?: string;
  model_id: string;
  min_pass_rate?: number;
  results: ReportCaseResult[];
}

function readJson<T>(filePath: string): T {
  const raw = readFileSync(filePath, "utf8");
  return JSON.parse(raw) as T;
}

export function runGate(input: GateInput): GateOutcome {
  const { goldPath, reportPath, activeVersion, activeFingerprint } = input;
  const failures: string[] = [];

  let gold: GoldFile;
  try {
    gold = readJson<GoldFile>(goldPath);
  } catch {
    failures.push(`gold file missing or unparseable: ${goldPath}`);
    return { ok: false, pass_rate: 0, passed: 0, total: 0, failures };
  }

  let report: ReportFile;
  try {
    report = readJson<ReportFile>(reportPath);
  } catch {
    failures.push(`no eval report for ${activeVersion}`);
    return { ok: false, pass_rate: 0, passed: 0, total: 0, failures };
  }

  if (report.prompt_version !== activeVersion) {
    failures.push(
      `active prompt ${activeVersion} has no matching report (${report.prompt_version})`,
    );
  }

  if (gold.prompt_version !== activeVersion) {
    failures.push(
      `active prompt ${activeVersion} has no matching gold (${gold.prompt_version})`,
    );
  }

  if (report.model_id !== gold.model_id) {
    failures.push(
      `model mismatch: report ${report.model_id} vs gold ${gold.model_id}`,
    );
  }

  // Fingerprint guard: an in-place edit of the active prompt changes its
  // fingerprint, so a stale report no longer matches and the gate fails until
  // `pnpm eval` regenerates it. A report with no fingerprint is rejected.
  if (report.prompt_fingerprint !== activeFingerprint) {
    failures.push(
      `prompt fingerprint mismatch: report ${report.prompt_fingerprint ?? "<none>"} vs active ${activeFingerprint} (re-run \`pnpm eval\` for the current prompt)`,
    );
  }

  const reportResults = Array.isArray(report.results) ? report.results : [];
  const goldCaseIds = new Set(gold.cases.map((goldCase) => goldCase.case_id));
  const reportCaseIds = new Set(reportResults.map((result) => result.case_id));

  const missingFromReport = gold.cases
    .map((goldCase) => goldCase.case_id)
    .filter((caseId) => !reportCaseIds.has(caseId));
  const extraInReport = reportResults
    .map((result) => result.case_id)
    .filter((caseId) => !goldCaseIds.has(caseId));

  if (missingFromReport.length > 0 || extraInReport.length > 0) {
    failures.push(
      `case coverage mismatch: missing ${JSON.stringify(missingFromReport)}, unexpected ${JSON.stringify(extraInReport)}`,
    );
  }

  // A duplicate case_id lets a forged second entry overwrite a failing one in
  // the scorer's by-id map; reject it outright.
  if (goldCaseIds.size !== gold.cases.length) {
    failures.push("duplicate case_id in gold cases");
  }

  if (reportCaseIds.size !== reportResults.length) {
    failures.push("duplicate case_id in report results");
  }

  // Anti-forgery: always recompute the pass rate from per-case results.
  const scored = scoreReport(reportResults, gold);
  const passRate = scored.pass_rate;

  if (passRate < gold.min_pass_rate) {
    failures.push(
      `pass rate ${passRate.toFixed(4)} below threshold ${gold.min_pass_rate}`,
    );
  }

  const ok = failures.length === 0;
  return {
    ok,
    pass_rate: passRate,
    passed: scored.passed,
    total: scored.total,
    failures,
  };
}

function main(): void {
  const evalsDir = path.dirname(fileURLToPath(import.meta.url));
  const goldPath = path.join(evalsDir, "gold", "block-06-gold-v1.json");
  const reportPath = path.join(
    evalsDir,
    "gate",
    `${ACTIVE_PROMPT_VERSION}.json`,
  );

  const outcome = runGate({
    goldPath,
    reportPath,
    activeVersion: ACTIVE_PROMPT_VERSION,
    activeFingerprint: getPrompt(ACTIVE_PROMPT_VERSION).fingerprint,
  });

  if (!outcome.ok) {
    for (const failure of outcome.failures) {
      process.stderr.write(`eval gate FAIL: ${failure}\n`);
    }
    process.exitCode = 1;
    return;
  }

  process.stdout.write(`eval gate OK: ${outcome.passed}/${outcome.total}\n`);
}

const isMain =
  process.argv[1] !== undefined &&
  fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);

if (isMain) {
  main();
}
