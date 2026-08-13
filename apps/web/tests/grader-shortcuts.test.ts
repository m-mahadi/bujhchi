import { describe, expect, it } from "vitest";

import { graderShortcut, nextUngradedPosition } from "../src/lib/teacher/grader-shortcuts";

describe("grader shortcuts", () => {
  it("maps Gradescope-style grading and viewer keys", () => {
    expect(graderShortcut({ key: "3", shiftKey: false })).toEqual({ type: "rubric", index: 2 });
    expect(graderShortcut({ key: "z", shiftKey: false })).toEqual({ type: "next_ungraded" });
    expect(graderShortcut({ key: "Enter", shiftKey: false })).toEqual({ type: "next" });
    expect(graderShortcut({ key: "ArrowLeft", shiftKey: false })).toEqual({ type: "previous" });
    expect(graderShortcut({ key: "ArrowRight", shiftKey: false })).toEqual({ type: "next" });
    expect(graderShortcut({ key: "G", shiftKey: true })).toEqual({ type: "zoom_in" });
    expect(graderShortcut({ key: "f", shiftKey: false })).toEqual({ type: "zoom_out" });
    expect(graderShortcut({ key: "0", shiftKey: false })).toEqual({ type: "fit" });
    expect(graderShortcut({ key: "r", shiftKey: true })).toEqual({ type: "rotate" });
    expect(graderShortcut({ key: "m", shiftKey: false })).toEqual({ type: "tool", tool: "none" });
    expect(graderShortcut({ key: "d", shiftKey: false })).toEqual({ type: "tool", tool: "pen" });
    expect(graderShortcut({ key: "c", shiftKey: false })).toEqual({ type: "tool", tool: "text" });
    expect(graderShortcut({ key: "v", shiftKey: false })).toEqual({ type: "view" });
    expect(graderShortcut({ key: "?", shiftKey: true })).toEqual({ type: "help" });
  });

  it("keeps unknown keys inert", () => {
    expect(graderShortcut({ key: "q", shiftKey: false })).toBeNull();
    expect(graderShortcut({ key: "r", shiftKey: false })).toBeNull();
  });

  it("wraps next-ungraded navigation without returning the current answer", () => {
    const questions = [
      { answers: [{ status: "uploaded" }, { status: "graded" }] },
      { answers: [{ status: "graded" }, { status: "uploaded" }] },
    ];
    expect(nextUngradedPosition(questions, 1, 1)).toEqual([0, 0]);
    expect(nextUngradedPosition([{ answers: [{ status: "graded" }] }], 0, 0)).toBeNull();
  });
});
