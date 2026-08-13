import { randomInt } from "node:crypto";

import type { SupabaseClient } from "@supabase/supabase-js";

import { createServiceSupabaseClient } from "../api/supabase";
import { createQuestionPdfSignedUrlFromPath } from "../question-bank/pdf";

export { createQuestionPdfSignedUrlFromPath } from "../question-bank/pdf";

type UntypedClient = SupabaseClient<any>;

export type QuestionBankSubject = {
  board: string;
  subject: string;
  question_count: number;
};

export type QuestionBankTopic = {
  id: string;
  board: string;
  subject: string;
  topic_number: number;
  topic_slug: string;
  topic_name: string;
  question_count: number;
};

export type QuestionBankPreview = {
  id: string;
  label: string;
  year: string | null;
  session: string | null;
  maxMarks: number | null;
  preview: string;
  text: string;
  hasDiagram: boolean;
};

export type GenerateQuestionSetResult = {
  questions: QuestionBankPreview[];
  repeatsUsed: number;
  available: number;
};

export type FullQuestionBankQuestion = {
  id: string;
  topic_id: string;
  board: string;
  subject: string;
  question_text: string;
  mark_scheme_text: string | null;
  max_marks: number | null;
  has_diagram: boolean;
  question_storage_path: string | null;
  source_meta: {
    question_label?: string | null;
    year?: string | null;
    session?: string | null;
    [key: string]: unknown;
  } | null;
};

type QuestionRow = {
  id: string;
  topic_id: string;
  board: string;
  subject: string;
  question_text: string;
  mark_scheme_text: string | null;
  max_marks: number | null;
  has_diagram: boolean;
  question_storage_path: string | null;
  source_meta: {
    question_label?: string | null;
    year?: string | null;
    session?: string | null;
    [key: string]: unknown;
  } | null;
};

const QUESTION_SELECT =
  "id, topic_id, board, subject, question_text, mark_scheme_text, max_marks, has_diagram, question_storage_path, source_meta";
function serviceClient(): UntypedClient {
  return createServiceSupabaseClient() as unknown as UntypedClient;
}

function normalizePreviewText(questionText: string): string {
  const cleaned = questionText
    .replace(/\\qquad|\\quad|\\,|\\!/g, " ")
    .replace(/\[diagram:[^\]]*]/gi, " ")
    .replace(/^\s*\**\s*(?:question\s*)?\d{1,2}\s*[.)\-:]?\s*/i, "")
    .replace(/\s+/g, " ")
    .trim();

  if (cleaned.length <= 220) {
    return cleaned;
  }

  const clipped = cleaned.slice(0, 220);
  const lastSpace = clipped.lastIndexOf(" ");
  return (lastSpace >= 140 ? clipped.slice(0, lastSpace) : clipped).trim();
}

function questionLabel(row: QuestionRow): string {
  const rawLabel =
    typeof row.source_meta?.question_label === "string" ? row.source_meta.question_label.trim() : "";
  return rawLabel || "Question";
}

function toPreview(row: QuestionRow): QuestionBankPreview {
  return {
    id: row.id,
    label: questionLabel(row),
    year:
      typeof row.source_meta?.year === "string" && row.source_meta.year.trim().length > 0
        ? row.source_meta.year.trim()
        : null,
    session:
      typeof row.source_meta?.session === "string" && row.source_meta.session.trim().length > 0
        ? row.source_meta.session.trim()
        : null,
    maxMarks: row.max_marks,
    preview: normalizePreviewText(row.question_text),
    text: row.question_text,
    hasDiagram: Boolean(row.question_storage_path),
  };
}

/** Signed URL for an original question PDF (service-role; teacher/admin gated by caller). */
export async function getQuestionPdfSignedUrl(questionId: string): Promise<string | null> {
  const service = serviceClient();
  const row = await service
    .from("question_bank_questions")
    .select("question_storage_path")
    .eq("id", questionId)
    .eq("status", "active")
    .maybeSingle();
  if (row.error || !row.data?.question_storage_path) {
    return null;
  }
  return createQuestionPdfSignedUrlFromPath(row.data.question_storage_path);
}

function shuffleRows<T>(rows: T[]): T[] {
  const copy = [...rows];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swapIndex = randomInt(index + 1);
    const current = copy[index];
    copy[index] = copy[swapIndex] as T;
    copy[swapIndex] = current as T;
  }
  return copy;
}

export async function listSubjects(): Promise<QuestionBankSubject[]> {
  const service = serviceClient();
  // Server-side aggregate (RPC) — avoids PostgREST's 1000-row cap that made
  // client-side counting drop boards/subjects and report wrong totals.
  const result = await service.rpc("question_bank_subjects");
  if (result.error) {
    throw new Error(result.error.message);
  }
  return ((result.data ?? []) as Array<{ board: string; subject: string; question_count: number }>)
    .map((row) => ({
      board: row.board,
      subject: row.subject,
      question_count: Number(row.question_count),
    }))
    // Hide subjects with too few verified questions to assign from (e.g. English
    // Literature, which uses holistic essay marking, not per-question schemes).
    .filter((row) => row.question_count >= 15)
    .sort(
      (left, right) =>
        left.board.localeCompare(right.board) ||
        right.question_count - left.question_count ||
        left.subject.localeCompare(right.subject),
    );
}

export async function listTopics(board: string, subject: string): Promise<QuestionBankTopic[]> {
  const service = serviceClient();
  const result = await service.rpc("question_bank_topics_with_counts", {
    p_board: board,
    p_subject: subject,
  });
  if (result.error) {
    throw new Error(result.error.message);
  }
  return ((result.data ?? []) as Array<{
    id: string;
    board: string;
    subject: string;
    topic_number: number;
    topic_slug: string;
    topic_name: string;
    question_count: number;
  }>)
    .map((topic) => ({
      id: topic.id,
      board: topic.board,
      subject: topic.subject,
      topic_number: topic.topic_number,
      topic_slug: topic.topic_slug,
      topic_name: topic.topic_name,
      question_count: Number(topic.question_count),
    }))
    // Hide topics with no verified questions (e.g. essay/writing topics whose
    // mark schemes are levels grids, not answer keys) so teachers never pick an
    // empty topic.
    .filter((topic) => topic.question_count > 0);
}

export async function generateQuestionSet(input: {
  teacherId: string;
  topicId: string;
  count: number;
  excludeIds?: string[];
}): Promise<GenerateQuestionSetResult> {
  const service = serviceClient();
  const questionsResult = await service
    .from("question_bank_questions")
    .select(QUESTION_SELECT)
    .eq("topic_id", input.topicId)
    .eq("status", "active");

  if (questionsResult.error) {
    throw new Error(questionsResult.error.message);
  }

  const allQuestions = (questionsResult.data ?? []) as QuestionRow[];
  if (allQuestions.length === 0 || input.count <= 0) {
    return { questions: [], repeatsUsed: 0, available: allQuestions.length };
  }

  const usageResult = await service
    .from("teacher_question_usage")
    .select("question_bank_question_id")
    .eq("teacher_id", input.teacherId)
    .in(
      "question_bank_question_id",
      allQuestions.map((question) => question.id),
    );

  if (usageResult.error) {
    throw new Error(usageResult.error.message);
  }

  const seenIds = new Set(
    ((usageResult.data ?? []) as Array<{ question_bank_question_id: string }>).map(
      (row) => row.question_bank_question_id,
    ),
  );
  const excludedIds = new Set(input.excludeIds ?? []);
  const pool =
    allQuestions.filter((question) => !excludedIds.has(question.id)).length >= input.count
      ? allQuestions.filter((question) => !excludedIds.has(question.id))
      : allQuestions;

  // our own generated questions are served before past-paper ones (still
  // randomised within each origin group, and unseen before seen)
  const isGenerated = (q: QuestionRow) => q.source_meta?.origin === "generated";
  const generatedFirst = (rows: QuestionRow[]) => [
    ...rows.filter(isGenerated),
    ...rows.filter((q) => !isGenerated(q)),
  ];
  const unseenPool = pool.filter((question) => !seenIds.has(question.id));
  const seenPool = pool.filter((question) => seenIds.has(question.id));
  const unseen = generatedFirst(shuffleRows(unseenPool));
  const seen = generatedFirst(shuffleRows(seenPool));
  const ordered = [...unseen, ...seen].slice(0, Math.min(input.count, pool.length));
  const unseenCount = ordered.filter((question) => !seenIds.has(question.id)).length;

  return {
    questions: ordered.map(toPreview),
    repeatsUsed: Math.max(0, ordered.length - unseenCount),
    available: allQuestions.length,
  };
}

export type TopicQuestion = {
  id: string;
  label: string;
  year: string | null;
  session: string | null;
  maxMarks: number | null;
  text: string;
  hasDiagram: boolean;
  seen: boolean;
};

/** All active questions in a topic that have a non-empty mark scheme, unseen first, stable order. */
export async function listTopicQuestions(input: {
  teacherId: string;
  topicId: string;
}): Promise<TopicQuestion[]> {
  const service = serviceClient();
  const result = await service.rpc("question_bank_browse", {
    p_teacher_id: input.teacherId,
    p_topic_id: input.topicId,
  });
  if (result.error) throw new Error(result.error.message);

  return ((result.data ?? []) as Array<{
    id: string;
    label: string;
    year: string | null;
    session: string | null;
    max_marks: number | null;
    search_text: string;
    has_diagram: boolean;
    seen: boolean;
  }>).map((row) => ({
    id: row.id,
    label: row.label,
    year: row.year,
    session: row.session,
    maxMarks: row.max_marks,
    text: row.search_text,
    hasDiagram: row.has_diagram,
    seen: row.seen,
  }));
}

export async function getQuestionsFull(ids: string[]): Promise<FullQuestionBankQuestion[]> {
  if (ids.length === 0) {
    return [];
  }

  const service = serviceClient();
  const result = await service
    .from("question_bank_questions")
    .select(QUESTION_SELECT)
    .in("id", ids)
    // active-only: a question disabled after generation (e.g. a mark-scheme
    // mismatch) must never be materialised into an assignment.
    .eq("status", "active");

  if (result.error) {
    throw new Error(result.error.message);
  }

  const rows = new Map(
    ((result.data ?? []) as QuestionRow[]).map((row) => [row.id, row] as const),
  );

  return ids
    .map((id) => rows.get(id))
    .filter((row): row is QuestionRow => Boolean(row));
}
