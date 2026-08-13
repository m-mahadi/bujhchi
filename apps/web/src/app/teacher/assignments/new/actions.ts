"use server";

import type { SupabaseClient } from "@supabase/supabase-js";

import { requireSession } from "../../../../lib/auth/require-session";
import { callTeacherCreateAssignment } from "../../../../lib/assignments/create-assignment-rpc";
import { callTeacherRecordAssignmentMaterial } from "../../../../lib/assignments/record-material-rpc";
import {
  buildAssignmentMaterialStoragePath,
  createAssignmentMaterialSignedUploadUrl,
} from "../../../../lib/assignments/storage";
import { createServiceSupabaseClient } from "../../../../lib/api/supabase";
import { createQuestionBankAssignmentFromBank } from "../../../../lib/teacher/question-bank-assignment";
import {
  generateQuestionSet,
  getQuestionPdfSignedUrl,
  getQuestionsFull,
  listSubjects,
  listTopicQuestions,
  listTopics,
  type GenerateQuestionSetResult,
  type QuestionBankSubject,
  type QuestionBankTopic,
  type TopicQuestion,
} from "../../../../lib/teacher/question-bank";

export type CreateAssignmentResult =
  | { ok: true; assignmentId: string }
  | { ok: false; message: string };

export async function createAssignment(input: {
  title: string;
  subject: string;
}): Promise<CreateAssignmentResult> {
  const { supabase } = await requireSession({ allow: ["teacher", "admin"] });

  const title = input.title.trim();
  const subject = input.subject.trim();
  if (!title || !subject) {
    return { ok: false, message: "Enter a title and subject." };
  }

  const rpc = await callTeacherCreateAssignment(supabase, { title, subject });
  if (rpc.error || !rpc.data?.[0]?.assignment_id) {
    if (rpc.error && /not authorized|active plan/i.test(rpc.error.message)) {
      return { ok: false, message: "Only teachers with an active plan can create assignments." };
    }
    return { ok: false, message: "Could not create the assignment. Please retry." };
  }
  const mode = await createServiceSupabaseClient().from("assignments").update({ grading_mode: "manual" }).eq("id", rpc.data[0].assignment_id);
  if (mode.error) return { ok: false, message: "Could not set up manual grading. Please retry." };
  return { ok: true, assignmentId: rpc.data[0].assignment_id };
}

export type PrepareUploadResult =
  | { ok: true; bucket: string; path: string; token: string }
  | { ok: false; message: string };

export async function prepareMaterialUpload(
  assignmentId: string,
  fileKind: "question_paper" | "mark_scheme",
): Promise<PrepareUploadResult> {
  const { supabase, session } = await requireSession({ allow: ["teacher", "admin"] });

  const teacher = await supabase
    .from("teachers")
    .select("id")
    .eq("auth_user_id", session.userId)
    .maybeSingle();
  if (teacher.error || !teacher.data?.id) {
    return { ok: false, message: "Your teacher profile could not be loaded." };
  }

  const storagePath = buildAssignmentMaterialStoragePath({
    teacherId: teacher.data.id,
    assignmentId,
    fileKind,
  });

  const record = await callTeacherRecordAssignmentMaterial(supabase, {
    assignmentId,
    fileKind,
    storagePath,
  });
  if (record.error || !record.data?.[0]?.storage_path) {
    return { ok: false, message: "Could not prepare the upload. Please retry." };
  }

  const signed = await createAssignmentMaterialSignedUploadUrl({
    fileKind,
    storagePath: record.data[0].storage_path,
  });
  if (!signed.ok) {
    return { ok: false, message: "Could not prepare the upload URL. Please retry." };
  }

  return { ok: true, bucket: signed.bucket, path: signed.path, token: signed.token };
}

export type MarkReadyResult = { ok: true } | { ok: false; message: string };

/**
 * Hands the assignment to the async extraction worker: requires both materials
 * uploaded, then flips `extraction_status` to "extracting". The worker
 * (apps/worker assignment-extraction stage) OCRs the QP + MS via Gemini, writes
 * `draft_extraction`, and sets "extracted" — at which point the review screen
 * shows the real questions. The review page already renders a "not ready yet"
 * state while status is "extracting".
 */
export async function markAssignmentReadyForReview(assignmentId: string): Promise<MarkReadyResult> {
  const { supabase, session } = await requireSession({ allow: ["teacher", "admin"] });

  const teacher = await supabase
    .from("teachers")
    .select("id")
    .eq("auth_user_id", session.userId)
    .maybeSingle();
  if (teacher.error || !teacher.data?.id) {
    return { ok: false, message: "Your teacher profile could not be loaded." };
  }

  const service = createServiceSupabaseClient();

  const assignment = await service
    .from("assignments")
    .select("qp_storage_path, ms_storage_path")
    .eq("id", assignmentId)
    .eq("teacher_id", teacher.data.id)
    .maybeSingle();
  if (assignment.error || !assignment.data) {
    return { ok: false, message: "Could not load this assignment. Please retry." };
  }
  if (!assignment.data.qp_storage_path || !assignment.data.ms_storage_path) {
    return {
      ok: false,
      message: "Upload both the question paper and the mark scheme before starting extraction.",
    };
  }

  const update = await service
    .from("assignments")
    .update({ extraction_status: "extracting", draft_extraction: null })
    .eq("id", assignmentId)
    .eq("teacher_id", teacher.data.id);

  if (update.error) {
    return { ok: false, message: "Could not start question extraction. Please retry." };
  }
  return { ok: true };
}

type TeacherSessionContext = {
  supabase: SupabaseClient<any>;
  teacherId: string;
};

export type QuestionBankDetail = {
  id: string;
  label: string;
  year: string | null;
  session: string | null;
  questionText: string;
  markSchemeText: string | null;
  maxMarks: number | null;
  hasDiagram: boolean;
};

export async function getBankQuestionPdfUrlAction(
  questionId: string,
): Promise<{ ok: true; url: string } | { ok: false; message: string }> {
  try {
    await requireTeacherContext();
    const url = await getQuestionPdfSignedUrl(questionId.trim());
    if (!url) {
      return { ok: false, message: "No question PDF for this question." };
    }
    return { ok: true, url };
  } catch (error) {
    return { ok: false, message: toActionErrorMessage(error, "Could not load the question PDF.") };
  }
}

export type GenerateBankSetResult =
  | ({ ok: true } & GenerateQuestionSetResult)
  | { ok: false; message: string };

export async function listSubjectsAction(): Promise<
  { ok: true; subjects: QuestionBankSubject[] } | { ok: false; message: string }
> {
  try {
    await requireTeacherContext();
    const subjects = await listSubjects();
    return { ok: true, subjects };
  } catch (error) {
    return { ok: false, message: toActionErrorMessage(error, "Could not load subjects.") };
  }
}

export async function listTopicsAction(input: {
  board: string;
  subject: string;
}): Promise<{ ok: true; topics: QuestionBankTopic[] } | { ok: false; message: string }> {
  try {
    await requireTeacherContext();
    const board = input.board.trim();
    const subject = input.subject.trim();
    if (!board || !subject) {
      return { ok: false, message: "Choose a subject first." };
    }
    const topics = await listTopics(board, subject);
    return { ok: true, topics };
  } catch (error) {
    return { ok: false, message: toActionErrorMessage(error, "Could not load topics.") };
  }
}

export async function generateBankSet(input: {
  topicId: string;
  count: number;
  excludeIds?: string[];
}): Promise<GenerateBankSetResult> {
  try {
    const { teacherId } = await requireTeacherContext();
    const topicId = input.topicId.trim();
    const count = Number.isInteger(input.count) ? input.count : 0;
    if (!topicId) {
      return { ok: false, message: "Choose a topic first." };
    }
    if (count < 1 || count > 25) {
      return { ok: false, message: "Choose between 1 and 25 questions." };
    }

    const generated = await generateQuestionSet({
      teacherId,
      topicId,
      count,
      excludeIds: input.excludeIds ?? [],
    });

    if (generated.available === 0) {
      return { ok: false, message: "This topic has no active questions yet." };
    }
    if (generated.questions.length < count) {
      return {
        ok: false,
        message: `Only ${generated.available} questions are available in this topic.`,
      };
    }

    return { ok: true, ...generated };
  } catch (error) {
    return { ok: false, message: toActionErrorMessage(error, "Could not generate questions.") };
  }
}

export async function swapBankQuestion(input: {
  topicId: string;
  currentQuestionIds: string[];
}): Promise<
  | ({ ok: true } & GenerateQuestionSetResult & { question: GenerateQuestionSetResult["questions"][number] })
  | { ok: false; message: string }
> {
  try {
    const result = await generateBankSet({
      topicId: input.topicId,
      count: 1,
      excludeIds: input.currentQuestionIds,
    });
    if (!result.ok) {
      return result;
    }
    const question = result.questions[0];
    if (!question) {
      return { ok: false, message: "No replacement question is available." };
    }
    return {
      ok: true,
      questions: result.questions,
      repeatsUsed: result.repeatsUsed,
      available: result.available,
      question,
    };
  } catch (error) {
    return { ok: false, message: toActionErrorMessage(error, "Could not swap this question.") };
  }
}

export async function loadBankQuestionDetails(input: {
  questionIds: string[];
}): Promise<{ ok: true; questions: QuestionBankDetail[] } | { ok: false; message: string }> {
  try {
    await requireTeacherContext();
    if (input.questionIds.length === 0) {
      return { ok: false, message: "Generate a question set first." };
    }
    const questions = await getQuestionsFull(input.questionIds);
    return {
      ok: true,
      questions: questions.map((question) => ({
        id: question.id,
        label:
          typeof question.source_meta?.question_label === "string" &&
          question.source_meta.question_label.trim().length > 0
            ? question.source_meta.question_label.trim()
            : "Question",
        year:
          typeof question.source_meta?.year === "string" &&
          question.source_meta.year.trim().length > 0
            ? question.source_meta.year.trim()
            : null,
        session:
          typeof question.source_meta?.session === "string" &&
          question.source_meta.session.trim().length > 0
            ? question.source_meta.session.trim()
            : null,
        questionText: question.question_text,
        markSchemeText: question.mark_scheme_text,
        maxMarks: question.max_marks,
        hasDiagram: Boolean(question.question_storage_path),
      })),
    };
  } catch (error) {
    return { ok: false, message: toActionErrorMessage(error, "Could not load question preview.") };
  }
}

export async function createAssignmentFromBank(input: {
  title: string;
  subject: string;
  topicId: string;
  questionIds: string[];
}): Promise<CreateAssignmentResult> {
  try {
    const { supabase, teacherId } = await requireTeacherContext();
    const result = await createQuestionBankAssignmentFromBank({
      supabase,
      teacherId,
      title: input.title,
      subject: input.subject,
      topicId: input.topicId,
      questionIds: input.questionIds,
    });
    if (result.ok) {
      const mode = await createServiceSupabaseClient().from("assignments").update({ grading_mode: "manual" }).eq("id", result.assignmentId).eq("teacher_id", teacherId);
      if (mode.error) return { ok: false, message: "Could not set up manual grading. Please retry." };
    }
    return result.ok ? { ok: true, assignmentId: result.assignmentId } : { ok: false, message: result.message };
  } catch (error) {
    return { ok: false, message: toActionErrorMessage(error, "Could not create the assignment.") };
  }
}
export async function listTopicQuestionsAction(input: {
  topicId: string;
}): Promise<{ ok: true; questions: TopicQuestion[] } | { ok: false; message: string }> {
  try {
    const { teacherId } = await requireTeacherContext();
    const topicId = input.topicId.trim();
    if (!topicId) return { ok: false, message: "Choose a topic first." };
    const questions = await listTopicQuestions({ teacherId, topicId });
    return { ok: true, questions };
  } catch (error) {
    return { ok: false, message: toActionErrorMessage(error, "Could not load questions.") };
  }
}

async function requireTeacherContext(): Promise<TeacherSessionContext> {
  const { supabase, session } = await requireSession({ allow: ["teacher", "admin"] });
  const teacher = await supabase
    .from("teachers")
    .select("id")
    .eq("auth_user_id", session.userId)
    .maybeSingle();

  if (teacher.error || !teacher.data?.id) {
    throw new Error("teacher_profile_missing");
  }

  return { supabase, teacherId: teacher.data.id };
}

function toActionErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message === "teacher_profile_missing") {
    return "Your teacher profile could not be loaded.";
  }
  return fallback;
}
