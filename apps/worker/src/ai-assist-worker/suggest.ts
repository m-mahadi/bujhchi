import { createHash } from "node:crypto";

export type AssistRubricItem = { id: string; points: number };

function score(method: string, maxMarks: number, items: AssistRubricItem[], mask: number): number {
  let total = method === "positive" ? 0 : maxMarks;
  for (let index = 0; index < items.length; index += 1) if (mask & (1 << index)) total += items[index]!.points;
  return Math.max(0, Math.min(maxMarks, total));
}

/** Maps the grader's proposed total to the closest existing rubric subset. */
export function suggestRubricItemIds(method: string, maxMarks: number, proposedMarks: number, items: AssistRubricItem[]): string[] {
  const usable = items.slice(0, 16);
  const target = Math.max(0, Math.min(maxMarks, Math.round(proposedMarks)));
  let bestMask = 0;
  let bestDistance = Number.POSITIVE_INFINITY;
  let bestCount = Number.POSITIVE_INFINITY;
  for (let mask = 0; mask < 2 ** usable.length; mask += 1) {
    const distance = Math.abs(score(method, maxMarks, usable, mask) - target);
    const count = mask.toString(2).replaceAll("0", "").length;
    if (distance < bestDistance || (distance === bestDistance && count < bestCount)) {
      bestMask = mask; bestDistance = distance; bestCount = count;
    }
  }
  return usable.filter((_, index) => bestMask & (1 << index)).map((item) => item.id);
}

export function answerSignature(images: Buffer[]): string {
  const hash = createHash("sha256");
  for (const image of images) {
    const length = Buffer.allocUnsafe(4); length.writeUInt32BE(image.length); hash.update(length); hash.update(image);
  }
  return hash.digest("hex");
}
