import { describe, expect, it } from "vitest";

import { summaryIsBusy } from "../src/loop.js";

describe("summaryIsBusy", () => {
  it("treats an all-zero counter summary as idle", () => {
    expect(
      summaryIsBusy({
        messages_read: 0,
        messages_acked: 0,
        messages_failed: 0,
        messages_dead_lettered: 0,
      }),
    ).toBe(false);
  });

  it("is busy when any counter is non-zero", () => {
    expect(summaryIsBusy({ messages_read: 1, messages_acked: 0 })).toBe(true);
    expect(summaryIsBusy({ messages_read: 0, messages_failed: 2 })).toBe(true);
    expect(summaryIsBusy({ picked: 3, extracted: 0, failed: 0 })).toBe(true);
    expect(summaryIsBusy({ messages_read: 0, messages_left: 5 })).toBe(true);
  });

  it("ignores non-numeric and negative values", () => {
    expect(summaryIsBusy({ note: "done", ok: true })).toBe(false);
    expect(summaryIsBusy({ drift: -1 })).toBe(false);
  });

  it("is idle for non-object summaries", () => {
    expect(summaryIsBusy(null)).toBe(false);
    expect(summaryIsBusy(undefined)).toBe(false);
    expect(summaryIsBusy(42)).toBe(false);
    expect(summaryIsBusy("busy")).toBe(false);
  });
});
