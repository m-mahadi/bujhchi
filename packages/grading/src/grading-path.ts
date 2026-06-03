// Pure grading-path decision used by the grading worker handler.

export type GradingPath = "killed" | "real" | "fake";

/**
 * Decide which grading path a job takes:
 *  - kill switch on  → 'killed' (job is force dead-lettered, reason provider_killed)
 *  - real enabled    → 'real'   (instrumented real grader)
 *  - otherwise       → 'fake'   (hermetic fake grader)
 */
export function decideGradingPath(input: {
  killSwitch: boolean;
  realEnabled: boolean;
}): GradingPath {
  if (input.killSwitch) {
    return "killed";
  }
  return input.realEnabled ? "real" : "fake";
}
