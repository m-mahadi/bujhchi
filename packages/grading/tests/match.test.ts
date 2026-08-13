import { describe, expect, it } from "vitest";

import { assessPaperMatch } from "../src/match";

const found = (n: number) => Array.from({ length: n }, () => ({ mark_scheme_found: true }));
const missing = (n: number) => Array.from({ length: n }, () => ({ mark_scheme_found: false }));

describe("assessPaperMatch", () => {
  it("passes a genuinely matching paper + mark scheme", () => {
    const a = assessPaperMatch({
      qpPaperCode: "9709/12/M/J/23",
      msPaperCode: "9709/12/M/J/23",
      questions: found(5),
    });
    expect(a.status).toBe("ok");
    expect(a.reason).toBe("");
  });

  it("flags when the two paper codes are clearly different papers", () => {
    const a = assessPaperMatch({
      qpPaperCode: "9709/12/M/J/23",
      msPaperCode: "9709/22/M/J/23",
      questions: found(5), // even if MS text was pulled, the codes disagree
    });
    expect(a.status).toBe("needs_review");
    expect(a.reason).toContain("9709/12/M/J/23");
    expect(a.reason).toContain("9709/22/M/J/23");
  });

  it("treats differently-formatted but equal codes as a match", () => {
    const a = assessPaperMatch({
      qpPaperCode: "9709 12 M J 23",
      msPaperCode: "9709/12/m/j/23",
      questions: found(3),
    });
    expect(a.status).toBe("ok");
  });

  it("flags when most questions have no matching mark scheme (codes absent)", () => {
    const a = assessPaperMatch({
      qpPaperCode: "",
      msPaperCode: "",
      questions: [...found(1), ...missing(4)], // 4 of 5 unmatched
    });
    expect(a.status).toBe("needs_review");
    expect(a.reason).toContain("4 of 5");
  });

  it("flags exactly-half unmatched on a short paper (boundary)", () => {
    const a = assessPaperMatch({
      qpPaperCode: "",
      msPaperCode: "",
      questions: [...found(2), ...missing(2)], // 2 of 4 = 50%
    });
    expect(a.status).toBe("needs_review");
  });

  it("does not flag a small number of unmatched questions", () => {
    const a = assessPaperMatch({
      qpPaperCode: "",
      msPaperCode: "",
      questions: [...found(4), ...missing(1)], // only 1 of 5
    });
    expect(a.status).toBe("ok");
  });

  it("falls through to coverage when only one code is printed", () => {
    const a = assessPaperMatch({
      qpPaperCode: "9709/12/M/J/23",
      msPaperCode: "",
      questions: missing(3),
    });
    expect(a.status).toBe("needs_review");
  });
});
