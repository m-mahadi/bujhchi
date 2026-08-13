export function normalizeQuestionPages(pageNumbers: number[], documentPages = 0): number[] {
  const maxPage = documentPages > 0 ? Math.floor(documentPages) : Number.MAX_SAFE_INTEGER;
  const pages = pageNumbers
    .filter((page) => Number.isFinite(page))
    .map((page) => Math.min(Math.max(1, Math.floor(page)), maxPage));
  const unique = [...new Set(pages)];
  return unique.length > 0 ? unique : [1];
}
