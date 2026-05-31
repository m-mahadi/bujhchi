import { describe, expect, it } from "vitest";

import * as domain from "../src";

describe("@bujhchi/domain public modules", () => {
  it("keeps the documented domain namespaces exported", () => {
    expect(Object.keys(domain).sort()).toEqual([
      "admin",
      "assignments",
      "billing",
      "classrooms",
      "grading",
      "identity",
      "notifications",
      "selfPractice",
      "storage",
      "submissions",
    ]);
  });
});
