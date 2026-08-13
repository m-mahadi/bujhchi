export type GraderShortcutAction =
  | { type: "rubric"; index: number }
  | { type: "previous" }
  | { type: "next" }
  | { type: "next_ungraded" }
  | { type: "zoom_in" }
  | { type: "zoom_out" }
  | { type: "fit" }
  | { type: "rotate" }
  | { type: "tool"; tool: "none" | "pen" | "text" }
  | { type: "view" }
  | { type: "help" };

export function graderShortcut(event: Pick<KeyboardEvent, "key" | "shiftKey">): GraderShortcutAction | null {
  if (/^[1-9]$/.test(event.key)) return { type: "rubric", index: Number(event.key) - 1 };
  if (event.key === "ArrowLeft") return { type: "previous" };
  if (event.key === "ArrowRight" || event.key === "Enter") return { type: "next" };
  if (event.key === "?") return { type: "help" };

  const key = event.key.toLowerCase();
  if (key === "z" || key === "u") return { type: "next_ungraded" };
  if (key === "g") return { type: "zoom_in" };
  if (key === "f") return { type: "zoom_out" };
  if (key === "0") return { type: "fit" };
  if (key === "r" && event.shiftKey) return { type: "rotate" };
  if (key === "m") return { type: "tool", tool: "none" };
  if (key === "d") return { type: "tool", tool: "pen" };
  if (key === "c") return { type: "tool", tool: "text" };
  if (key === "v") return { type: "view" };
  return null;
}

export function nextUngradedPosition(
  questions: ReadonlyArray<{ answers: ReadonlyArray<{ status: string }> }>,
  questionIndex: number,
  answerIndex: number,
): readonly [number, number] | null {
  const positions = questions.flatMap((question, q) => question.answers.map((answer, a) => ({ q, a, answer })));
  const current = positions.findIndex(({ q, a }) => q === questionIndex && a === answerIndex);
  for (let offset = 1; offset < positions.length; offset += 1) {
    const candidate = positions[(Math.max(0, current) + offset) % positions.length];
    if (candidate && candidate.answer.status !== "graded") return [candidate.q, candidate.a];
  }
  return null;
}
