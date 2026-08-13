import { readFileSync } from "node:fs";

import { scoreReport, type GoldCase, type ReportCaseResult } from "./score";

export interface GateInput {
  goldPath: string;
  reportPath: string;
  activeVersion: string;
  activeFingerprint: string;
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
  results: ReportCaseResult[];
}

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, "utf8")) as T;
}

export function runGate(input: GateInput) {
  const failures: string[] = [];
  let gold: GoldFile;
  let report: ReportFile;
  try {
    gold = readJson<GoldFile>(input.goldPath);
  } catch {
    failures.push(`gold file missing or unparseable: ${input.goldPath}`);
    return { ok: false, pass_rate: 0, passed: 0, total: 0, failures };
  }
  try {
    report = readJson<ReportFile>(input.reportPath);
  } catch {
    failures.push(`no eval report for ${input.activeVersion}`);
    return { ok: false, pass_rate: 0, passed: 0, total: 0, failures };
  }

  if (report.prompt_version !== input.activeVersion)
    failures.push(`active prompt ${input.activeVersion} has no matching report (${report.prompt_version})`);
  if (gold.prompt_version !== input.activeVersion)
    failures.push(`active prompt ${input.activeVersion} has no matching gold (${gold.prompt_version})`);
  if (report.model_id !== gold.model_id)
    failures.push(`model mismatch: report ${report.model_id} vs gold ${gold.model_id}`);
  if (report.prompt_fingerprint !== input.activeFingerprint)
    failures.push("prompt fingerprint mismatch");

  const goldIds = new Set(gold.cases.map((item) => item.case_id));
  const reportIds = new Set(report.results.map((item) => item.case_id));
  if (gold.cases.some((item) => !reportIds.has(item.case_id)) || report.results.some((item) => !goldIds.has(item.case_id)))
    failures.push("case coverage mismatch");
  if (goldIds.size !== gold.cases.length) failures.push("duplicate case_id in gold cases");
  if (reportIds.size !== report.results.length) failures.push("duplicate case_id in report results");

  const scored = scoreReport(report.results, gold);
  if (scored.pass_rate < gold.min_pass_rate)
    failures.push(`pass rate ${scored.pass_rate.toFixed(4)} below threshold ${gold.min_pass_rate}`);
  return { ok: failures.length === 0, ...scored, failures };
}
