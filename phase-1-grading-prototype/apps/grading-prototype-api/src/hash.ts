import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

export async function sha256File(filePath: string): Promise<string> {
  return sha256Buffer(await readFile(filePath));
}

export function sha256Buffer(buffer: Buffer | string): string {
  return createHash("sha256").update(buffer).digest("hex");
}

export function shortHash(hash: string): string {
  return hash.slice(0, 12);
}
