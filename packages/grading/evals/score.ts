import type { GradeResult } from "@bujhchi/types";

export interface GoldCase {
  case_id: string;
  max_marks: number;
  expected_marks: number;
  expected_outcome: string;
  tolerance: number | null;
  required_tags?: string[];
}

export interface ReportCaseResult {
  case_id: string;
  marks_awarded: number;
  max_marks: number;
  outcome_type: string;
  tags: string[];
}

export function effectiveTolerance(gold: GoldCase): number {
  return typeof gold.tolerance === "number" && Number.isInteger(gold.tolerance)
    ? gold.tolerance
    : Math.max(1, Math.round(gold.max_marks * 0.1));
}

export function scoreCase(
  result: Pick<GradeResult, "outcome_type" | "marks_awarded" | "tags">,
  gold: GoldCase,
) {
  const tolerance = effectiveTolerance(gold);
  const requiredTags = gold.required_tags ?? [];
  const resultTags = result.tags ?? [];
  const missing_tags = requiredTags.filter((tag) => !resultTags.includes(tag));
  return {
    case_id: gold.case_id,
    passed:
      result.outcome_type === gold.expected_outcome &&
      Math.abs(result.marks_awarded - gold.expected_marks) <= tolerance &&
      missing_tags.length === 0,
    expected_outcome: gold.expected_outcome,
    actual_outcome: result.outcome_type,
    expected_marks: gold.expected_marks,
    actual_marks: result.marks_awarded,
    tolerance,
    required_tags: requiredTags,
    missing_tags,
  };
}

export function scoreReport(results: ReportCaseResult[], gold: { cases: GoldCase[] }) {
  const byId = new Map(results.map((result) => [result.case_id, result]));
  const per_case = gold.cases.map((expected) => {
    const actual = byId.get(expected.case_id);
    return scoreCase(
      actual
        ? {
            outcome_type: actual.outcome_type as GradeResult["outcome_type"],
            marks_awarded: actual.marks_awarded,
            tags: actual.tags,
          }
        : {
            outcome_type: "__missing__" as GradeResult["outcome_type"],
            marks_awarded: Number.NaN,
            tags: [],
          },
      expected,
    );
  });
  const passed = per_case.filter((item) => item.passed).length;
  return {
    total: per_case.length,
    passed,
    pass_rate: per_case.length === 0 ? 0 : passed / per_case.length,
    per_case,
  };
}
