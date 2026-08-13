import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import * as path from "node:path";

import { describe, expect, it } from "vitest";

import { runGate } from "../evals/gate";

const ACTIVE = "block-06.v2-general-mechanics";
const FP = "test-fingerprint-abc123";

const gold = {
  prompt_version: ACTIVE,
  model_id: "gemini-3.1-flash-lite",
  min_pass_rate: 0.8,
  cases: [
    { case_id: "a", max_marks: 10, expected_marks: 8, expected_outcome: "graded", tolerance: null, required_tags: [] },
    { case_id: "b", max_marks: 10, expected_marks: 5, expected_outcome: "graded", tolerance: null, required_tags: [] },
  ],
};

function writeFixtures(
  report: unknown,
  goldOverride: unknown = gold,
): { goldPath: string; reportPath: string } {
  const dir = mkdtempSync(path.join(tmpdir(), "gate-"));
  const goldPath = path.join(dir, "gold.json");
  const reportPath = path.join(dir, "report.json");
  writeFileSync(goldPath, JSON.stringify(goldOverride));
  if (report !== undefined) {
    writeFileSync(reportPath, JSON.stringify(report));
  }
  return { goldPath, reportPath };
}

function passingResults() {
  return [
    { case_id: "a", marks_awarded: 8, max_marks: 10, outcome_type: "graded", tags: [] },
    { case_id: "b", marks_awarded: 5, max_marks: 10, outcome_type: "graded", tags: [] },
  ];
}

function gate(goldPath: string, reportPath: string) {
  return runGate({ goldPath, reportPath, activeVersion: ACTIVE, activeFingerprint: FP });
}

describe("runGate", () => {
  it("passes a valid report", () => {
    const { goldPath, reportPath } = writeFixtures({
      prompt_version: ACTIVE,
      prompt_fingerprint: FP,
      model_id: "gemini-3.1-flash-lite",
      results: passingResults(),
    });
    const out = gate(goldPath, reportPath);
    expect(out.ok).toBe(true);
    expect(out.pass_rate).toBe(1);
    expect(out.passed).toBe(2);
    expect(out.total).toBe(2);
  });

  it("fails when the report file is missing", () => {
    const { goldPath, reportPath } = writeFixtures(undefined);
    const out = gate(goldPath, reportPath);
    expect(out.ok).toBe(false);
    expect(out.failures.join(" ")).toContain(`no eval report for ${ACTIVE}`);
  });

  it("fails when the gold file is missing", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "gate-"));
    const out = runGate({
      goldPath: path.join(dir, "missing-gold.json"),
      reportPath: path.join(dir, "missing-report.json"),
      activeVersion: ACTIVE,
      activeFingerprint: FP,
    });
    expect(out.ok).toBe(false);
    expect(out.failures.join(" ")).toContain("gold file missing");
  });

  it("fails on prompt_version mismatch", () => {
    const { goldPath, reportPath } = writeFixtures({
      prompt_version: "old-version",
      prompt_fingerprint: FP,
      model_id: "gemini-3.1-flash-lite",
      results: passingResults(),
    });
    const out = gate(goldPath, reportPath);
    expect(out.ok).toBe(false);
    expect(out.failures.join(" ")).toContain("has no matching report");
  });

  it("fails when the gold prompt_version is stale", () => {
    const { goldPath, reportPath } = writeFixtures(
      {
        prompt_version: ACTIVE,
        prompt_fingerprint: FP,
        model_id: "gemini-3.1-flash-lite",
        results: passingResults(),
      },
      { ...gold, prompt_version: "old-gold-version" },
    );
    const out = gate(goldPath, reportPath);
    expect(out.ok).toBe(false);
    expect(out.failures.join(" ")).toContain("has no matching gold");
  });

  it("fails on prompt_fingerprint mismatch (in-place prompt edit)", () => {
    const { goldPath, reportPath } = writeFixtures({
      prompt_version: ACTIVE,
      prompt_fingerprint: "stale-fingerprint",
      model_id: "gemini-3.1-flash-lite",
      results: passingResults(),
    });
    const out = gate(goldPath, reportPath);
    expect(out.ok).toBe(false);
    expect(out.failures.join(" ")).toContain("fingerprint mismatch");
  });

  it("fails when the report omits prompt_fingerprint", () => {
    const { goldPath, reportPath } = writeFixtures({
      prompt_version: ACTIVE,
      model_id: "gemini-3.1-flash-lite",
      results: passingResults(),
    });
    const out = gate(goldPath, reportPath);
    expect(out.ok).toBe(false);
    expect(out.failures.join(" ")).toContain("fingerprint mismatch");
  });

  it("fails on model mismatch", () => {
    const { goldPath, reportPath } = writeFixtures({
      prompt_version: ACTIVE,
      prompt_fingerprint: FP,
      model_id: "some-other-model",
      results: passingResults(),
    });
    const out = gate(goldPath, reportPath);
    expect(out.ok).toBe(false);
    expect(out.failures.join(" ")).toContain("model mismatch");
  });

  it("fails on case coverage mismatch", () => {
    const { goldPath, reportPath } = writeFixtures({
      prompt_version: ACTIVE,
      prompt_fingerprint: FP,
      model_id: "gemini-3.1-flash-lite",
      results: [passingResults()[0]],
    });
    const out = gate(goldPath, reportPath);
    expect(out.ok).toBe(false);
    expect(out.failures.join(" ")).toContain("case coverage mismatch");
  });

  it("fails on a duplicate case_id in the report", () => {
    const { goldPath, reportPath } = writeFixtures({
      prompt_version: ACTIVE,
      prompt_fingerprint: FP,
      model_id: "gemini-3.1-flash-lite",
      results: [
        { case_id: "a", marks_awarded: 0, max_marks: 10, outcome_type: "graded", tags: [] }, // real fail
        { case_id: "a", marks_awarded: 8, max_marks: 10, outcome_type: "graded", tags: [] }, // forged pass overwrite
        { case_id: "b", marks_awarded: 5, max_marks: 10, outcome_type: "graded", tags: [] },
      ],
    });
    const out = gate(goldPath, reportPath);
    expect(out.ok).toBe(false);
    expect(out.failures.join(" ")).toContain("duplicate case_id");
  });

  it("fails on a duplicate case_id in the gold file", () => {
    const { goldPath, reportPath } = writeFixtures(
      {
        prompt_version: ACTIVE,
        prompt_fingerprint: FP,
        model_id: "gemini-3.1-flash-lite",
        results: passingResults(),
      },
      {
        ...gold,
        cases: [
          ...gold.cases,
          { case_id: "a", max_marks: 10, expected_marks: 8, expected_outcome: "graded", tolerance: null, required_tags: [] },
        ],
      },
    );
    const out = gate(goldPath, reportPath);
    expect(out.ok).toBe(false);
    expect(out.failures.join(" ")).toContain("duplicate case_id in gold");
  });

  it("fails below threshold", () => {
    const { goldPath, reportPath } = writeFixtures({
      prompt_version: ACTIVE,
      prompt_fingerprint: FP,
      model_id: "gemini-3.1-flash-lite",
      results: [
        { case_id: "a", marks_awarded: 0, max_marks: 10, outcome_type: "graded", tags: [] },
        { case_id: "b", marks_awarded: 0, max_marks: 10, outcome_type: "graded", tags: [] },
      ],
    });
    const out = gate(goldPath, reportPath);
    expect(out.ok).toBe(false);
    expect(out.failures.join(" ")).toContain("below threshold");
  });

  it("recomputes pass_rate (anti-forgery: ignores a forged stored rate)", () => {
    const { goldPath, reportPath } = writeFixtures({
      prompt_version: ACTIVE,
      prompt_fingerprint: FP,
      model_id: "gemini-3.1-flash-lite",
      pass_rate: 1,
      passed: 2,
      total: 2,
      results: [
        { case_id: "a", marks_awarded: 0, max_marks: 10, outcome_type: "graded", tags: [] },
        { case_id: "b", marks_awarded: 0, max_marks: 10, outcome_type: "graded", tags: [] },
      ],
    });
    const out = gate(goldPath, reportPath);
    expect(out.ok).toBe(false);
    expect(out.pass_rate).toBe(0);
  });
});
