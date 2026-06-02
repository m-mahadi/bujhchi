import type { ScannedPage } from "../../scanner/DocumentScannerPort";
import {
  MAX_PAGE_BYTES,
  MAX_PAGES,
  type CapturedAnswer,
  type DraftPage,
} from "./types";

// Pure page-list logic for the answer capture screen. No React, no native
// modules, so it is unit-testable in the node test environment.

/** Pages still allowed before reaching MAX_PAGES. */
export function remainingCapacity(pages: DraftPage[]): number {
  return Math.max(0, MAX_PAGES - pages.length);
}

/** Converts scanner output into draft pages, allocating stable ids. */
export function scannedToDraftPages(
  scanned: ScannedPage[],
  makeId: () => string,
): DraftPage[] {
  return scanned.map((page) => ({
    id: makeId(),
    uri: page.uri,
    file_size_bytes: page.sizeBytes,
    width: page.width,
    height: page.height,
  }));
}

/** Appends pages, never exceeding MAX_PAGES (extra incoming pages are dropped). */
export function appendPages(pages: DraftPage[], incoming: DraftPage[]): DraftPage[] {
  return [...pages, ...incoming].slice(0, MAX_PAGES);
}

export function removePage(pages: DraftPage[], id: string): DraftPage[] {
  return pages.filter((page) => page.id !== id);
}

/** Moves a page one slot earlier (-1) or later (+1); a no-op at the boundaries. */
export function movePage(pages: DraftPage[], id: string, direction: -1 | 1): DraftPage[] {
  const index = pages.findIndex((page) => page.id === id);
  if (index === -1) {
    return pages;
  }
  const target = index + direction;
  if (target < 0 || target >= pages.length) {
    return pages;
  }
  const next = [...pages];
  const [moved] = next.splice(index, 1);
  next.splice(target, 0, moved as DraftPage);
  return next;
}

export function isOversize(bytes: number): boolean {
  return bytes > MAX_PAGE_BYTES;
}

export function hasOversizePage(pages: DraftPage[]): boolean {
  return pages.some((page) => isOversize(page.file_size_bytes));
}

/** Confirm is allowed once there is at least one page and none exceed the size cap. */
export function canConfirm(pages: DraftPage[]): boolean {
  return pages.length > 0 && !hasOversizePage(pages);
}

/** Freezes the ordered draft pages into the CapturedAnswer handed to the upload step. */
export function buildCapturedAnswer(
  questionNumber: string,
  pages: DraftPage[],
): CapturedAnswer {
  return {
    question_number: questionNumber,
    pages: pages.map((page, index) => ({
      page_index: index,
      uri: page.uri,
      file_size_bytes: page.file_size_bytes,
      width: page.width,
      height: page.height,
    })),
  };
}

export function formatBytes(bytes: number): string {
  if (bytes <= 0) {
    return "Size unavailable";
  }
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  const kb = bytes / 1024;
  if (kb < 1024) {
    return `${kb.toFixed(0)} KB`;
  }
  return `${(kb / 1024).toFixed(1)} MB`;
}
