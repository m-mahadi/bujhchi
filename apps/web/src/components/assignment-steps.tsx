import Link from "next/link";

const STEPS = [
  { n: 1, label: "Details & upload" },
  { n: 2, label: "Confirm questions" },
  { n: 3, label: "Deliver to a batch" },
] as const;

/**
 * With an assignmentId, completed/upcoming steps that have a page become links
 * so the teacher can move between review and deliver without hunting through
 * the assignments list.
 */
export function AssignmentSteps({
  current,
  assignmentId,
}: {
  current: 1 | 2 | 3;
  assignmentId?: string;
}) {
  const hrefFor = (n: number): string | null => {
    if (!assignmentId || n === current) return null;
    if (n === 2) return `/teacher/assignments/${assignmentId}/review`;
    if (n === 3) return `/teacher/assignments/${assignmentId}/deliver`;
    return null;
  };

  return (
    <ol className="asgn-steps" aria-label="Assignment progress">
      {STEPS.map((step) => {
        const state = step.n < current ? "done" : step.n === current ? "current" : "todo";
        const href = hrefFor(step.n);
        const body = (
          <>
            <span className="asgn-step-num">{state === "done" ? "✓" : step.n}</span>
            <span className="asgn-step-label">{step.label}</span>
          </>
        );
        return (
          <li
            key={step.n}
            className={`asgn-step asgn-step-${state}`}
            aria-current={state === "current" ? "step" : undefined}
          >
            {href ? (
              <Link href={href} className="asgn-step-link">
                {body}
              </Link>
            ) : (
              body
            )}
          </li>
        );
      })}
    </ol>
  );
}
