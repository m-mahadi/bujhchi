import type { TeacherProductType } from "../payments";
import { isTeacherProductType } from "../payments";
import { PRICE_BOOK_V1, PRICE_BOOK_VERSION_V1, type PriceBookEntry } from "./v1";

export { PRICE_BOOK_V1, PRICE_BOOK_VERSION_V1 } from "./v1";
export type { PriceBookEntry } from "./v1";

// The currently-active price-book version. Order creation snapshots this.
export const ACTIVE_PRICE_BOOK_VERSION = PRICE_BOOK_VERSION_V1;
const ACTIVE_PRICE_BOOK = PRICE_BOOK_V1;

export interface ResolvedPriceBookEntry {
  version: string;
  entry: PriceBookEntry;
}

/**
 * Resolve a product_type against the active price book.
 * Returns null for any unknown product_type so the caller can emit a
 * domain-specific INVALID_PRODUCT_TYPE rather than crashing.
 */
export function resolvePriceBookEntry(productType: string): ResolvedPriceBookEntry | null {
  if (!isTeacherProductType(productType)) {
    return null;
  }
  const entry = ACTIVE_PRICE_BOOK[productType as TeacherProductType];
  return { version: ACTIVE_PRICE_BOOK_VERSION, entry };
}
