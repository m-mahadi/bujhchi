import { describe, expect, it } from "vitest";

import type { ScannedPage } from "../src/scanner/DocumentScannerPort";
import {
  appendPages,
  buildCapturedAnswer,
  canConfirm,
  formatBytes,
  hasOversizePage,
  isOversize,
  movePage,
  remainingCapacity,
  removePage,
  scannedToDraftPages,
} from "../src/lib/capture/pages";
import { MAX_PAGES, MAX_PAGE_BYTES, type DraftPage } from "../src/lib/capture/types";

function draft(id: string, bytes = 100_000): DraftPage {
  return { id, uri: `file://${id}.jpg`, file_size_bytes: bytes, width: 1000, height: 1400 };
}

function scanned(uri: string, bytes = 100_000): ScannedPage {
  return { uri, sizeBytes: bytes, width: 1000, height: 1400 };
}

describe("scannedToDraftPages", () => {
  it("maps scanner pages and allocates ids", () => {
    let n = 0;
    const drafts = scannedToDraftPages([scanned("a"), scanned("b")], () => `id${(n += 1)}`);
    expect(drafts).toEqual([
      { id: "id1", uri: "a", file_size_bytes: 100_000, width: 1000, height: 1400 },
      { id: "id2", uri: "b", file_size_bytes: 100_000, width: 1000, height: 1400 },
    ]);
  });
});

describe("appendPages / remainingCapacity", () => {
  it("appends and never exceeds MAX_PAGES", () => {
    const start = [draft("1"), draft("2")];
    expect(remainingCapacity(start)).toBe(MAX_PAGES - 2);
    const result = appendPages(start, [draft("3"), draft("4"), draft("5")]);
    expect(result).toHaveLength(MAX_PAGES);
    expect(result.map((p) => p.id)).toEqual(["1", "2", "3", "4"]);
    expect(remainingCapacity(result)).toBe(0);
  });
});

describe("removePage", () => {
  it("removes by id and leaves others", () => {
    const result = removePage([draft("1"), draft("2"), draft("3")], "2");
    expect(result.map((p) => p.id)).toEqual(["1", "3"]);
  });
});

describe("movePage", () => {
  const pages = [draft("1"), draft("2"), draft("3")];

  it("moves a page later", () => {
    expect(movePage(pages, "1", 1).map((p) => p.id)).toEqual(["2", "1", "3"]);
  });

  it("moves a page earlier", () => {
    expect(movePage(pages, "3", -1).map((p) => p.id)).toEqual(["1", "3", "2"]);
  });

  it("is a no-op past the boundaries or for unknown ids", () => {
    expect(movePage(pages, "1", -1).map((p) => p.id)).toEqual(["1", "2", "3"]);
    expect(movePage(pages, "3", 1).map((p) => p.id)).toEqual(["1", "2", "3"]);
    expect(movePage(pages, "x", 1).map((p) => p.id)).toEqual(["1", "2", "3"]);
  });
});

describe("size enforcement", () => {
  it("flags pages over the cap", () => {
    expect(isOversize(MAX_PAGE_BYTES)).toBe(false);
    expect(isOversize(MAX_PAGE_BYTES + 1)).toBe(true);
    expect(hasOversizePage([draft("1"), draft("2", MAX_PAGE_BYTES + 1)])).toBe(true);
    expect(hasOversizePage([draft("1")])).toBe(false);
  });
});

describe("canConfirm", () => {
  it("requires at least one page and no oversize page", () => {
    expect(canConfirm([])).toBe(false);
    expect(canConfirm([draft("1")])).toBe(true);
    expect(canConfirm([draft("1"), draft("2", MAX_PAGE_BYTES + 1)])).toBe(false);
  });
});

describe("buildCapturedAnswer", () => {
  it("freezes ordered pages with sequential page_index and drops ids", () => {
    const answer = buildCapturedAnswer("3a", [draft("x", 111), draft("y", 222)]);
    expect(answer.question_number).toBe("3a");
    expect(answer.pages).toEqual([
      { page_index: 0, uri: "file://x.jpg", file_size_bytes: 111, width: 1000, height: 1400 },
      { page_index: 1, uri: "file://y.jpg", file_size_bytes: 222, width: 1000, height: 1400 },
    ]);
  });
});

describe("formatBytes", () => {
  it("formats and reports unavailable for zero", () => {
    expect(formatBytes(0)).toBe("Size unavailable");
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(2048)).toBe("2 KB");
    expect(formatBytes(1_500_000)).toBe("1.4 MB");
  });
});
