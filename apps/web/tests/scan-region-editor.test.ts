import { describe, expect, it } from "vitest";

import { moveNormalizedRect, resizeNormalizedRect } from "../src/lib/teacher/scan-region-editor";

describe("scan region editor", () => {
  it("keeps moved and resized regions inside the normalized page", () => {
    expect(moveNormalizedRect({ x: 0.8, y: 0.8, width: 0.2, height: 0.2 }, 0.5, -2)).toEqual({ x: 0.8, y: 0, width: 0.2, height: 0.2 });
    expect(resizeNormalizedRect({ x: 0.75, y: 0.7, width: 0.2, height: 0.2 }, 0.5, 0.5)).toEqual({ x: 0.75, y: 0.7, width: 0.25, height: 0.30000000000000004 });
  });
});
