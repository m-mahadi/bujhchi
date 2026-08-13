import path from "node:path";
import { promises as fs } from "node:fs";

import * as dotenv from "dotenv";
import { createClient } from "@supabase/supabase-js";

dotenv.config({ quiet: true });
dotenv.config({ path: path.resolve(process.cwd(), ".env.local"), quiet: true });
dotenv.config({ path: path.resolve(process.cwd(), ".env.supabase-cloud.local"), quiet: true });
dotenv.config({ path: path.resolve(process.cwd(), "apps/web/.env.local"), quiet: true });

const ROOT = process.env.QP_BANK_ROOT ?? "D:\\bujhchi-qp\\syllabus-topics";
const BUCKET = "question-bank";
const MAX_BYTES = 5 * 1024 * 1024;
const APPLY = process.argv.includes("--apply");
const limitIndex = process.argv.indexOf("--limit");
const LIMIT = limitIndex >= 0 ? Number(process.argv[limitIndex + 1]) : 0;
const concurrencyIndex = process.argv.indexOf("--concurrency");
const CONCURRENCY = concurrencyIndex >= 0 ? Number(process.argv[concurrencyIndex + 1]) : 8;

const CAMBRIDGE_LOCAL_SUBJECTS = {
  "English Language B": "English Language",
  "Further Pure Mathematics": "Further Mathematics",
  "Mathematics B": "Mathematics",
};

export function localSourceParts(sourceKey) {
  const parts = sourceKey.split("/");
  if (parts[0] === "Cambridge" && CAMBRIDGE_LOCAL_SUBJECTS[parts[1]]) {
    parts[1] = CAMBRIDGE_LOCAL_SUBJECTS[parts[1]];
  }
  return parts;
}

const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) throw new Error("Missing Supabase environment variables");
if (!Number.isInteger(CONCURRENCY) || CONCURRENCY < 1 || CONCURRENCY > 32) {
  throw new Error("--concurrency must be between 1 and 32");
}

const db = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });

async function missingRows() {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const result = await db
      .from("question_bank_questions")
      .select("id, source_key, question_storage_path, mark_scheme_storage_path")
      .eq("status", "active")
      .order("id", { ascending: true })
      .range(from, from + 999);
    if (result.error) throw new Error(result.error.message);
    rows.push(
      ...result.data.filter(
        (row) => !row.question_storage_path || (row.question_storage_path && !row.mark_scheme_storage_path),
      ),
    );
    if (result.data.length < 1000) return LIMIT ? rows.slice(0, LIMIT) : rows;
  }
}

async function inspect(row) {
  const assets = [];
  for (const [column, filename] of [
    ["question_storage_path", "question.pdf"],
    ["mark_scheme_storage_path", "mark-scheme.pdf"],
  ]) {
    if (row[column] || (column === "mark_scheme_storage_path" && !row.question_storage_path)) continue;
    const file = path.join(ROOT, ...localSourceParts(row.source_key), filename);
    try {
      const stat = await fs.stat(file);
      assets.push({ column, file, bytes: stat.size, storagePath: `${row.source_key}/${filename}` });
    } catch (error) {
      if (error?.code !== "ENOENT") throw error;
      assets.push({ column, missing: true });
    }
  }
  return { ...row, assets };
}

async function upload(row, asset) {
  const pdf = await fs.readFile(asset.file);
  const stored = await db.storage
    .from(BUCKET)
    .upload(asset.storagePath, pdf, { contentType: "application/pdf", upsert: true });
  if (stored.error) throw new Error(`upload ${row.source_key}: ${stored.error.message}`);
  const updated = await db
    .from("question_bank_questions")
    .update({ [asset.column]: asset.storagePath })
    .eq("id", row.id);
  if (updated.error) throw new Error(`update ${row.source_key}: ${updated.error.message}`);
}

async function main() {
  const rows = await missingRows();
  const inspected = await Promise.all(rows.map(inspect));
  const candidates = inspected.flatMap((row) => row.assets.map((asset) => ({ row, asset })));
  const ready = candidates.filter(({ asset }) => !asset.missing && asset.bytes <= MAX_BYTES);
  const missing = candidates.filter(({ asset }) => asset.missing);
  const oversized = candidates.filter(({ asset }) => !asset.missing && asset.bytes > MAX_BYTES);
  const bytes = ready.reduce((sum, { asset }) => sum + asset.bytes, 0);
  const missingBySubject = Object.fromEntries(
    [...missing.reduce((counts, { row }) => {
      const parts = row.source_key.split("/");
      const name = parts[0] === "generated" ? "generated" : `${parts[0] ?? "unknown"}/${parts[1] ?? "unknown"}`;
      counts.set(name, (counts.get(name) ?? 0) + 1);
      return counts;
    }, new Map()).entries()].sort(),
  );
  console.log(JSON.stringify({ apply: APPLY, rows: rows.length, ready: ready.length, missing: missing.length, oversized: oversized.length, bytes, missingBySubject }, null, 2));
  if (!APPLY || ready.length === 0) return;

  let completed = 0;
  for (let offset = 0; offset < ready.length; offset += CONCURRENCY) {
    await Promise.all(ready.slice(offset, offset + CONCURRENCY).map(({ row, asset }) => upload(row, asset)));
    completed += Math.min(CONCURRENCY, ready.length - offset);
    if (completed % 100 === 0 || completed === ready.length) console.log(`uploaded ${completed}/${ready.length}`);
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
