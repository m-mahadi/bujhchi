import type { GradeResult } from "@bujhchi/types";

export interface GoldCase {
  case_id: string;
  max_marks: number;
  expected_marks: number;
  expected_outcome: string;
  tolerance: number | null;
  human_validated?: boolean;
  required_tags?: string[];
}

export interface CaseScore {
  case_id: string;
  passed: boolean;
  expected_outcome: string;
  actual_outcome: string;
  expected_marks: number;
  actual_marks: number;
  tolerance: number;
  required_tags: string[];
  missing_tags: string[];
}

export interface ReportCaseResult {
  case_id: string;
  marks_awarded: number;
  max_marks: number;
  outcome_type: string;
  tags: string[];
}

export interface ReportScore {
  total: number;
  passed: number;
  pass_rate: number;
  per_case: CaseScore[];
}

export function effectiveTolerance(goldCase: GoldCase): number {
  if (
    typeof goldCase.tolerance === "number" &&
    Number.isInteger(goldCase.tolerance)
  ) {
    return goldCase.tolerance;
  }
  return Math.max(1, Math.round(0.1 * goldCase.max_marks));
}

export function scoreCase(
  result: Pick<GradeResult, "outcome_type" | "marks_awarded" | "tags">,
  goldCase: GoldCase,
): CaseScore {
  const tolerance = effectiveTolerance(goldCase);
  const requiredTags = goldCase.required_tags ?? [];
  const resultTags = result.tags ?? [];
  const missingTags = requiredTags.filter((tag) => !resultTags.includes(tag));

  const outcomeMatch = result.outcome_type === goldCase.expected_outcome;
  const withinTolerance =
    Math.abs(result.marks_awarded - goldCase.expected_marks) <= tolerance;
  const tagsOk = missingTags.length === 0;

  return {
    case_id: goldCase.case_id,
    passed: outcomeMatch && withinTolerance && tagsOk,
    expected_outcome: goldCase.expected_outcome,
    actual_outcome: result.outcome_type,
    expected_marks: goldCase.expected_marks,
    actual_marks: result.marks_awarded,
    tolerance,
    required_tags: requiredTags,
    missing_tags: missingTags,
  };
}

function missingResult(): Pick<
  GradeResult,
  "outcome_type" | "marks_awarded" | "tags"
> {
  // A sentinel that cannot match any gold case: NaN marks fail every
  // tolerance check and "__missing__" matches no expected_outcome.
  return {
    outcome_type: "__missing__" as GradeResult["outcome_type"],
    marks_awarded: Number.NaN,
    tags: [],
  };
}

export function scoreReport(
  reportResults: ReportCaseResult[],
  gold: { cases: GoldCase[] },
): ReportScore {
  const byCaseId = new Map<string, ReportCaseResult>();
  for (const reportCase of reportResults) {
    byCaseId.set(reportCase.case_id, reportCase);
  }

  const perCase: CaseScore[] = [];
  for (const goldCase of gold.cases) {
    const reportCase = byCaseId.get(goldCase.case_id);
    if (!reportCase) {
      // A gold case with no report entry is a FAILED case, not a skip — so the
      // pass rate is sound even if the caller does not separately check
      // coverage. Total is always gold.cases.length.
      perCase.push(scoreCase(missingResult(), goldCase));
      continue;
    }
    perCase.push(
      scoreCase(
        {
          outcome_type: reportCase.outcome_type as GradeResult["outcome_type"],
          marks_awarded: reportCase.marks_awarded,
          tags: reportCase.tags,
        },
        goldCase,
      ),
    );
  }

  const total = perCase.length;
  const passed = perCase.filter((caseScore) => caseScore.passed).length;
  const pass_rate = total === 0 ? 0 : passed / total;

  return { total, passed, pass_rate, per_case: perCase };
}
