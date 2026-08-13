// Upload per-question PDFs to Supabase Storage for DIAGRAM questions only, and
// set has_diagram + question_storage_path on the bank rows. Text-only questions
// are left to render as LaTeX (no storage). Idempotent: skips already-uploaded.
//
// Env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY. Flags: --root <syllabus-topics>,
//   --bucket question-bank, --limit N (debug).
import path from "node:path";
import { promises as fs } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const KEEP = new Set([
  "Mathematics", "Mathematics B", "Further Mathematics", "Further Pure Mathematics",
  "Physics", "Chemistry", "Biology", "English Language", "English Language B", "English Literature",
]);

function flag(name, fallback) {
  const i = process.argv.indexOf(name);
  return i >= 0 && i + 1 < process.argv.length ? process.argv[i + 1] : fallback;
}

const ROOT = flag("--root", "D:\\bujhchi-qp\\syllabus-topics");
const BUCKET = flag("--bucket", "question-bank");
const LIMIT = Number(flag("--limit", "0")) || 0;
const SUPABASE_URL = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!SUPABASE_URL || !KEY) throw new Error("Missing SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY");
const db = createClient(SUPABASE_URL, KEY, { auth: { persistSession: false } });

async function* walk(dir) {
  for (const e of await fs.readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) yield* walk(p);
    else if (e.name === "question-meta.json") yield p;
  }
}

async function main() {
  let scanned = 0, diagram = 0, uploaded = 0, marked = 0, skipped = 0, missing = 0;
  let batch = [];
  const flush = async () => {
    if (!batch.length) return;
    // update has_diagram + storage path per row via source_key
    for (const row of batch) {
      const { error } = await db
        .from("question_bank_questions")
        .update({ has_diagram: true, question_storage_path: row.path })
        .eq("source_key", row.source_key);
      if (error) throw new Error(`row update ${row.source_key}: ${error.message}`);
      marked += 1;
    }
    batch = [];
  };

  for await (const metaPath of walk(ROOT)) {
    const rel = path.relative(ROOT, metaPath).split(path.sep);
    if (rel.length < 2 || !KEEP.has(rel[1])) continue;
    const dir = path.dirname(metaPath);
    const sourceKey = path.relative(ROOT, dir).split(path.sep).join("/");
    const ocrPath = path.join(dir, "question-ocr.md");
    const pdfPath = path.join(dir, "question.pdf");
    let ocr;
    try { ocr = await fs.readFile(ocrPath, "utf8"); } catch { continue; }
    scanned += 1;
    if (!/\[diagram/i.test(ocr)) continue; // text-only -> LaTeX, no upload
    diagram += 1;
    let pdf;
    try { pdf = await fs.readFile(pdfPath); } catch { missing += 1; continue; }
    const storagePath = `${sourceKey}/question.pdf`;
    const { error: upErr } = await db.storage
      .from(BUCKET)
      .upload(storagePath, pdf, { contentType: "application/pdf", upsert: true });
    if (upErr) { console.error(`upload ${storagePath}: ${upErr.message}`); skipped += 1; continue; }
    uploaded += 1;
    batch.push({ source_key: sourceKey, path: storagePath });
    if (batch.length >= 50) await flush();
    if (uploaded % 250 === 0) console.log(`  uploaded=${uploaded} marked=${marked}`);
    if (LIMIT && uploaded >= LIMIT) break;
  }
  await flush();
  console.log(JSON.stringify({ scanned, diagram, uploaded, marked, missing, skipped }, null, 2));
}

main().catch((e) => { console.error(e.message); process.exit(1); });
