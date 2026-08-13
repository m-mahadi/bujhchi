import path from "node:path";
import { promises as fs } from "node:fs";

import * as dotenv from "dotenv";
import { createClient } from "@supabase/supabase-js";

dotenv.config({ quiet: true });
dotenv.config({ path: path.resolve(process.cwd(), ".env.local"), override: true, quiet: true });

const DEFAULT_SUBJECTS = [
  "Mathematics",
  "Mathematics B",
  "Further Mathematics",
  "Further Pure Mathematics",
  "Physics",
  "Chemistry",
  "Biology",
  "English Language",
  "English Language B",
  "English Literature",
  "Bangla",
];

function readFlag(name) {
  const index = process.argv.indexOf(name);
  if (index >= 0 && index + 1 < process.argv.length) {
    return process.argv[index + 1];
  }
  return undefined;
}

function requireEnv(...names) {
  for (const name of names) {
    if (process.env[name]) {
      return process.env[name];
    }
  }
  throw new Error(`Missing required env: ${names.join(" or ")}`);
}

function normalizeName(value) {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

function parseSubjectsFlag() {
  const raw = readFlag("--subjects");
  const values = raw
    ? raw.split(",").map((item) => item.trim()).filter(Boolean)
    : DEFAULT_SUBJECTS;
  return new Set(values.map(normalizeName));
}

function parseMaxPerTopic() {
  const raw = readFlag("--max-per-topic");
  if (!raw) return null;
  const value = Number.parseInt(raw, 10);
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error("--max-per-topic must be a positive integer.");
  }
  return value;
}

function parseMaxMarks(questionText) {
  const patterns = [
    /Total\s+for\s+Question\s+\S+\s+is\s+(\d+)\s+marks/i,
    /\[Total:\s*(\d+)\]/i,
    /\(Total\s+(\d+)\s+marks\)/i,
  ];
  for (const pattern of patterns) {
    const match = questionText.match(pattern);
    if (match?.[1]) {
      return Number.parseInt(match[1], 10);
    }
  }
  return null;
}

async function readTextIfPresent(filePath) {
  try {
    return await fs.readFile(filePath, "utf8");
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") {
      return null;
    }
    throw error;
  }
}

async function collectBundleDirs(rootDir) {
  const bundleDirs = [];
  async function walk(currentDir) {
    const entries = await fs.readdir(currentDir, { withFileTypes: true });
    const hasMeta = entries.some((entry) => entry.isFile() && entry.name === "question-meta.json");
    const hasQuestionText = entries.some((entry) => entry.isFile() && entry.name === "question-ocr.md");
    if (hasMeta && hasQuestionText) {
      bundleDirs.push(currentDir);
      return;
    }
    for (const entry of entries) {
      if (entry.isDirectory()) {
        await walk(path.join(currentDir, entry.name));
      }
    }
  }

  await walk(rootDir);
  bundleDirs.sort((left, right) => left.localeCompare(right));
  return bundleDirs;
}

async function main() {
  const supabaseUrl = requireEnv("SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_URL");
  const serviceKey = requireEnv("SUPABASE_SERVICE_ROLE_KEY");
  const bankRoot = process.env.QP_BANK_ROOT ?? "D:\\bujhchi-qp\\syllabus-topics";
  const allowedSubjects = parseSubjectsFlag();
  const maxPerTopic = parseMaxPerTopic();

  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const bundleDirs = await collectBundleDirs(bankRoot);
  const topics = new Map();
  const topicImportCounts = new Map();
  const questionRows = [];

  const summary = {
    bundles_scanned: 0,
    skipped_subject: 0,
    skipped_no_topic: 0,
    skipped_short_text: 0,
    skipped_topic_cap: 0,
    topics_seen: 0,
    questions_prepared: 0,
  };

  for (const bundleDir of bundleDirs) {
    summary.bundles_scanned += 1;

    const metaPath = path.join(bundleDir, "question-meta.json");
    const questionTextPath = path.join(bundleDir, "question-ocr.md");
    const markSchemePath = path.join(bundleDir, "mark-scheme-ocr.md");

    const meta = JSON.parse(await fs.readFile(metaPath, "utf8"));
    const subject = String(meta?.subject ?? "").trim();
    if (!subject || !allowedSubjects.has(normalizeName(subject))) {
      summary.skipped_subject += 1;
      continue;
    }

    const topic = meta?.topic;
    if (!topic || typeof topic.number !== "number" || !topic.slug || !topic.name) {
      summary.skipped_no_topic += 1;
      continue;
    }

    const board = String(meta?.board ?? "").trim();
    const specCode = String(meta?.spec_code ?? meta?.specCode ?? "").trim();
    const topicKey = [board, subject, specCode, String(topic.number)].join(":::");

    if (maxPerTopic !== null && (topicImportCounts.get(topicKey) ?? 0) >= maxPerTopic) {
      summary.skipped_topic_cap += 1;
      continue;
    }

    const questionText = (await fs.readFile(questionTextPath, "utf8")).trim();
    if (questionText.length < 40) {
      summary.skipped_short_text += 1;
      continue;
    }

    const markSchemeText = (await readTextIfPresent(markSchemePath))?.trim() ?? null;
    const relativeBundlePath = path.relative(bankRoot, bundleDir).replace(/\\/g, "/");

    topics.set(topicKey, {
      board,
      subject,
      spec_code: specCode,
      topic_number: topic.number,
      topic_slug: String(topic.slug),
      topic_name: String(topic.name),
      status: "active",
    });
    topicImportCounts.set(topicKey, (topicImportCounts.get(topicKey) ?? 0) + 1);

    questionRows.push({
      topicKey,
      source_key: relativeBundlePath,
      board,
      subject,
      question_text: questionText,
      mark_scheme_text: markSchemeText,
      max_marks: parseMaxMarks(questionText),
      source_meta: {
        year: meta?.year ?? null,
        session: meta?.session ?? null,
        paper_code: meta?.paper_code ?? meta?.paperCode ?? null,
        question_label: meta?.question_label ?? meta?.questionLabel ?? null,
        board,
        subject,
      },
      question_storage_path: null,
      mark_scheme_storage_path: null,
      status: "active",
    });
  }

  const topicRows = [...topics.values()];
  summary.topics_seen = topicRows.length;
  summary.questions_prepared = questionRows.length;

  for (let index = 0; index < topicRows.length; index += 500) {
    const chunk = topicRows.slice(index, index + 500);
    const result = await supabase
      .from("question_bank_topics")
      .upsert(chunk, { onConflict: "board,subject,spec_code,topic_number" });
    if (result.error) {
      throw new Error(`Topic upsert failed: ${result.error.message}`);
    }
  }

  const topicsResult = await supabase
    .from("question_bank_topics")
    .select("id, board, subject, spec_code, topic_number");
  if (topicsResult.error) {
    throw new Error(`Could not reload topics: ${topicsResult.error.message}`);
  }

  const topicIdByKey = new Map(
    (topicsResult.data ?? []).map((row) => [
      [row.board, row.subject, row.spec_code ?? "", String(row.topic_number)].join(":::"),
      row.id,
    ]),
  );

  const questionUpserts = questionRows.map((row) => {
    const topicId = topicIdByKey.get(row.topicKey);
    if (!topicId) {
      throw new Error(`Missing topic id for ${row.topicKey}`);
    }
    return {
      topic_id: topicId,
      source_key: row.source_key,
      board: row.board,
      subject: row.subject,
      question_text: row.question_text,
      mark_scheme_text: row.mark_scheme_text,
      max_marks: row.max_marks,
      source_meta: row.source_meta,
      question_storage_path: row.question_storage_path,
      mark_scheme_storage_path: row.mark_scheme_storage_path,
      status: row.status,
    };
  });

  for (let index = 0; index < questionUpserts.length; index += 500) {
    const chunk = questionUpserts.slice(index, index + 500);
    const result = await supabase
      .from("question_bank_questions")
      .upsert(chunk, { onConflict: "source_key" });
    if (result.error) {
      throw new Error(`Question upsert failed: ${result.error.message}`);
    }
  }

  console.log(
    JSON.stringify(
      {
        ok: true,
        root: bankRoot,
        subjects: [...allowedSubjects.values()],
        max_per_topic: maxPerTopic,
        ...summary,
      },
      null,
      2,
    ),
  );
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
