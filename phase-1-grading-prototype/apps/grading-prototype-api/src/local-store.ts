import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { config } from "./config.js";

export function storePath(...parts: string[]): string {
  return path.resolve(config.storeDir, ...parts);
}

export async function ensureStore(): Promise<void> {
  await Promise.all([
    mkdir(storePath("uploads"), { recursive: true }),
    mkdir(storePath("ocr-cache"), { recursive: true }),
    mkdir(storePath("paper-sessions"), { recursive: true }),
    mkdir(storePath("runs"), { recursive: true })
  ]);
}

export async function readJson<T>(filePath: string): Promise<T | undefined> {
  try {
    return JSON.parse(await readFile(filePath, "utf8")) as T;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
}

export async function writeJson(filePath: string, value: unknown): Promise<void> {
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}
