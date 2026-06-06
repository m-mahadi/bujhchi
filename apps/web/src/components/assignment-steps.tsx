const STEPS = [
  { n: 1, label: "Details & upload" },
  { n: 2, label: "Confirm questions" },
  { n: 3, label: "Deliver to a batch" },
] as const;

export function AssignmentSteps({ current }: { current: 1 | 2 | 3 }) {
  return (
    <ol className="asgn-steps" aria-label="Assignment progress">
      {STEPS.map((step) => {
        const state = step.n < current ? "done" : step.n === current ? "current" : "todo";
        return (
          <li key={step.n} className={`asgn-step asgn-step-${state}`} aria-current={state === "current" ? "step" : undefined}>
            <span className="asgn-step-num">{state === "done" ? "✓" : step.n}</span>
            <span className="asgn-step-label">{step.label}</span>
          </li>
        );
      })}
    </ol>
  );
}
