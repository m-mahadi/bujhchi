// Answer image capture types (Block 24).
//
// On React Native there is no in-memory Node Buffer; the document scanner
// yields file URIs (+ measured size). Block 25 uploads directly from the URI to
// Storage (the server never holds the bytes), so a CapturedAnswer carries the
// page `uri` and `file_size_bytes` rather than a Buffer. This is the on-device
// realization of the build order's CapturedAnswer shape.

/** Max pages a student may attach to one answer (Block 03: up to ~5 later; V1 = 4). */
export const MAX_PAGES = 4;

/** Hard per-page size cap (Block 03 recommendation; also enforced at Storage in Block 25). */
export const MAX_PAGE_BYTES = 2 * 1024 * 1024;

/** Soft per-page target from Block 03 (~1 MB) — used only for UI hints. */
export const TARGET_PAGE_BYTES = 1 * 1024 * 1024;

/** A page held in the capture screen before confirmation. `id` is a stable React key. */
export interface DraftPage {
  id: string;
  uri: string;
  file_size_bytes: number;
  width: number;
  height: number;
}

export interface CapturedPage {
  page_index: number;
  uri: string;
  file_size_bytes: number;
  width: number;
  height: number;
}

export interface CapturedAnswer {
  question_number: string;
  pages: CapturedPage[];
}
