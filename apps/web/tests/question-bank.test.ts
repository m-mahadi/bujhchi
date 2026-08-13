import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { generateQuestionSet, listTopicQuestions } from "../src/lib/teacher/question-bank";

const requireSessionMock = vi.fn();

vi.mock("../src/lib/auth/require-session", () => ({
  requireSession: (...args: unknown[]) => requireSessionMock(...args),
}));

import {
  createAssignmentFromBank,
  listTopicQuestionsAction,
  swapBankQuestion,
} from "../src/app/teacher/assignments/new/actions";

type Client = SupabaseClient<any>;

const repoRoot = fileURLToPath(new URL("../../..", import.meta.url));
const password = "test-password-123";
const createdEmails = new Set<string>();
const createdAssignmentIds = new Set<string>();
const createdQuestionIds = new Set<string>();
const createdTopicIds = new Set<string>();

let service: Client;
let anonKey: string;
let supabaseUrl: string;

function ensureSupabaseEnv(): void {
  if (
    process.env.SUPABASE_SERVICE_ROLE_KEY &&
    (process.env.SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
  ) {
    supabaseUrl =
      process.env.SUPABASE_URL ??
      process.env.NEXT_PUBLIC_SUPABASE_URL ??
      "http://127.0.0.1:54321";
    anonKey = process.env.SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
    return;
  }

  const rawStatus =
    process.platform === "win32"
      ? execFileSync("cmd.exe", ["/d", "/s", "/c", "pnpm exec supabase status -o json"], {
          cwd: repoRoot,
          encoding: "utf8",
          stdio: ["ignore", "pipe", "ignore"],
        })
      : execFileSync("pnpm", ["exec", "supabase", "status", "-o", "json"], {
          cwd: repoRoot,
          encoding: "utf8",
          stdio: ["ignore", "pipe", "ignore"],
        });
  const status = JSON.parse(rawStatus) as {
    API_URL: string;
    ANON_KEY: string;
    SERVICE_ROLE_KEY: string;
  };

  process.env.SUPABASE_URL = status.API_URL;
  process.env.NEXT_PUBLIC_SUPABASE_URL = status.API_URL;
  process.env.SUPABASE_ANON_KEY = status.ANON_KEY;
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = status.ANON_KEY;
  process.env.SUPABASE_SERVICE_ROLE_KEY = status.SERVICE_ROLE_KEY;
  supabaseUrl = status.API_URL;
  anonKey = status.ANON_KEY;
}

function serviceClient(): Client {
  return createClient(supabaseUrl, process.env.SUPABASE_SERVICE_ROLE_KEY ?? "", {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

function anonClient(): Client {
  return createClient(supabaseUrl, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

async function createTeacher(options?: {
  withPlan?: boolean;
}): Promise<{ email: string; teacherId: string; authUserId: string; accessToken: string; client: Client }> {
  const suffix = randomUUID().slice(0, 8);
  const email = `qb-teacher-${suffix}@example.com`;
  createdEmails.add(email);

  const authUser = await service.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (authUser.error || !authUser.data.user) {
    throw new Error(authUser.error?.message ?? "failed to create auth user");
  }

  const rpc = await service.rpc("create_signup_identity", {
    p_auth_user_id: authUser.data.user.id,
    p_role: "teacher",
    p_full_name: "Question Bank Teacher",
    p_email: email,
  });
  if (rpc.error || !rpc.data?.[0]) {
    throw new Error(rpc.error?.message ?? "failed to create teacher profile");
  }

  const teacherId = rpc.data[0].profile_id;
  if (options?.withPlan !== false) {
    await service.from("teacher_plan_periods").insert({
      teacher_id: teacherId,
      status: "active",
      started_at: new Date(Date.now() - 60_000).toISOString(),
      expires_at: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
      included_credits_granted: 500,
    });
  }

  const client = anonClient();
  const signIn = await client.auth.signInWithPassword({ email, password });
  if (signIn.error || !signIn.data.session?.access_token) {
    throw new Error(signIn.error?.message ?? "failed to sign in teacher");
  }

  return {
    email,
    teacherId,
    authUserId: authUser.data.user.id,
    accessToken: signIn.data.session.access_token,
    client,
  };
}

async function createStudent(): Promise<{ accessToken: string; client: Client }> {
  const suffix = randomUUID().slice(0, 8);
  const email = `qb-student-${suffix}@example.com`;
  createdEmails.add(email);

  const authUser = await service.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (authUser.error || !authUser.data.user) {
    throw new Error(authUser.error?.message ?? "failed to create auth user");
  }

  const rpc = await service.rpc("create_signup_identity", {
    p_auth_user_id: authUser.data.user.id,
    p_role: "student",
    p_full_name: "Question Bank Student",
    p_email: email,
  });
  if (rpc.error || !rpc.data?.[0]) {
    throw new Error(rpc.error?.message ?? "failed to create student profile");
  }

  const client = anonClient();
  const signIn = await client.auth.signInWithPassword({ email, password });
  if (signIn.error || !signIn.data.session?.access_token) {
    throw new Error(signIn.error?.message ?? "failed to sign in student");
  }

  return { accessToken: signIn.data.session.access_token, client };
}

async function createTopic(input?: Partial<{
  board: string;
  subject: string;
  spec_code: string;
  topic_number: number;
  topic_slug: string;
  topic_name: string;
}>): Promise<{ id: string; board: string; subject: string; topic_name: string }> {
  const row = {
    board: input?.board ?? "Edexcel",
    subject: input?.subject ?? "Physics",
    spec_code: input?.spec_code ?? "4PH1",
    topic_number: input?.topic_number ?? 1,
    topic_slug: input?.topic_slug ?? `topic-${randomUUID().slice(0, 6)}`,
    topic_name: input?.topic_name ?? "Forces and motion",
    status: "active",
  };
  const insert = await service.from("question_bank_topics").insert(row).select("id, board, subject, topic_name").single();
  expect(insert.error).toBeNull();
  const topic = insert.data as { id: string; board: string; subject: string; topic_name: string };
  createdTopicIds.add(topic.id);
  return topic;
}

async function createQuestion(input: {
  topicId: string;
  board?: string;
  subject?: string;
  label: string;
  questionText?: string;
  markSchemeText?: string | null;
  maxMarks?: number | null;
  sourceKey?: string;
}): Promise<{ id: string }> {
  const insert = await service
    .from("question_bank_questions")
    .insert({
      topic_id: input.topicId,
      board: input.board ?? "Edexcel",
      subject: input.subject ?? "Physics",
      question_text:
        input.questionText ??
        `${input.label} Explain why the resultant force is zero when the object moves at constant velocity.`,
      mark_scheme_text: input.markSchemeText ?? `${input.label} M1 mentions balanced forces.`,
      max_marks: input.maxMarks ?? 4,
      source_meta: { question_label: input.label, board: input.board ?? "Edexcel", subject: input.subject ?? "Physics" },
      source_key: input.sourceKey ?? `seed/${randomUUID()}`,
      question_storage_path: `seed/${randomUUID()}/question.pdf`,
      mark_scheme_storage_path: `seed/${randomUUID()}/mark-scheme.pdf`,
      status: "active",
    })
    .select("id")
    .single();
  expect(insert.error).toBeNull();
  const id = (insert.data as { id: string }).id;
  createdQuestionIds.add(id);
  return { id };
}

async function cleanupEmail(email: string): Promise<void> {
  const users = await service.auth.admin.listUsers({ page: 1, perPage: 1000 });
  const match = users.data.users.find((user) => user.email?.toLowerCase() === email.toLowerCase());
  if (!match) return;

  const teacher = await service.from("teachers").select("id").eq("auth_user_id", match.id).maybeSingle();
  if (teacher.data?.id) {
    await service.from("teacher_plan_periods").delete().eq("teacher_id", teacher.data.id);
  }

  await service.from("teachers").delete().eq("auth_user_id", match.id);
  await service.from("students").delete().eq("auth_user_id", match.id);
  await service.from("auth_user_roles").delete().eq("auth_user_id", match.id);
  await service.auth.admin.deleteUser(match.id);
}

function mockTeacherSession(teacher: {
  teacherId: string;
  authUserId: string;
  client: Client;
}): void {
  requireSessionMock.mockResolvedValue({
    supabase: teacher.client,
    session: { userId: teacher.authUserId, role: "teacher" },
  });
}

beforeAll(() => {
  ensureSupabaseEnv();
  service = serviceClient();
});

afterEach(async () => {
  requireSessionMock.mockReset();

  for (const assignmentId of createdAssignmentIds) {
    await service.from("assignment_questions").delete().eq("assignment_id", assignmentId);
    await service.from("assignments").delete().eq("id", assignmentId);
  }
  createdAssignmentIds.clear();

  if (createdQuestionIds.size > 0) {
    await service
      .from("question_bank_questions")
      .delete()
      .in("id", [...createdQuestionIds]);
  }
  createdQuestionIds.clear();

  if (createdTopicIds.size > 0) {
    await service
      .from("question_bank_topics")
      .delete()
      .in("id", [...createdTopicIds]);
  }
  createdTopicIds.clear();

  for (const email of createdEmails) {
    await cleanupEmail(email);
  }
  createdEmails.clear();
});

describe("question-bank teacher assignment flow", () => {
  it("generateQuestionSet returns the requested count and prefers unseen questions", async () => {
    const teacher = await createTeacher();
    const topic = await createTopic();
    const seen = await createQuestion({ topicId: topic.id, label: "Q1" });
    const unseenA = await createQuestion({ topicId: topic.id, label: "Q2" });
    const unseenB = await createQuestion({ topicId: topic.id, label: "Q3" });

    await service.rpc("record_teacher_question_usage", {
      p_teacher_id: teacher.teacherId,
      p_question_ids: [seen.id],
    });

    const first = await generateQuestionSet({
      teacherId: teacher.teacherId,
      topicId: topic.id,
      count: 2,
    });
    expect(first.questions).toHaveLength(2);
    expect(first.questions.map((question) => question.id).sort()).toEqual(
      [unseenA.id, unseenB.id].sort(),
    );
    expect(first.repeatsUsed).toBe(0);
    expect(first.available).toBe(3);

    const second = await generateQuestionSet({
      teacherId: teacher.teacherId,
      topicId: topic.id,
      count: 3,
    });
    expect(second.questions).toHaveLength(3);
    expect(second.questions.map((question) => question.id)).toContain(seen.id);
    expect(second.repeatsUsed).toBe(1);
  });

  it("swapBankQuestion excludes the current set when alternatives exist", async () => {
    const teacher = await createTeacher();
    const topic = await createTopic();
    const questionA = await createQuestion({ topicId: topic.id, label: "Q1" });
    const questionB = await createQuestion({ topicId: topic.id, label: "Q2" });
    const replacement = await createQuestion({ topicId: topic.id, label: "Q3" });

    mockTeacherSession(teacher);

    const result = await swapBankQuestion({
      topicId: topic.id,
      currentQuestionIds: [questionA.id, questionB.id],
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.question.id).toBe(replacement.id);
    expect([questionA.id, questionB.id]).not.toContain(result.question.id);
  });

  it("createAssignmentFromBank confirms the assignment snapshot and increments usage on repeat", async () => {
    const teacher = await createTeacher();
    const topic = await createTopic({ topic_name: "Momentum" });
    const questionA = await createQuestion({
      topicId: topic.id,
      label: "Q1",
      questionText: "Question 1\nState the definition of momentum.",
      markSchemeText: "Momentum is mass times velocity.",
      maxMarks: 3,
    });
    const questionB = await createQuestion({
      topicId: topic.id,
      label: "Q2",
      questionText: "Question 2\nExplain why total momentum is conserved.",
      markSchemeText: "No external resultant force acts on the system.",
      maxMarks: 5,
    });

    mockTeacherSession(teacher);

    const first = await createAssignmentFromBank({
      title: "",
      subject: topic.subject,
      topicId: topic.id,
      questionIds: [questionA.id, questionB.id],
    });

    expect(first.ok).toBe(true);
    if (!first.ok) return;
    createdAssignmentIds.add(first.assignmentId);

    const assignment = await service
      .from("assignments")
      .select("status, extraction_status, total_max_marks, title")
      .eq("id", first.assignmentId)
      .single();
    expect(assignment.error).toBeNull();
    expect(assignment.data?.status).toBe("ready");
    expect(assignment.data?.extraction_status).toBe("confirmed");
    expect(assignment.data?.total_max_marks).toBe(8);
    expect(assignment.data?.title).toBe("Momentum practice");

    const questions = await service
      .from("assignment_questions")
      .select("question_number, question_text, rubric_notes, max_marks, is_selected")
      .eq("assignment_id", first.assignmentId)
      .order("display_order", { ascending: true });
    expect(questions.error).toBeNull();
    expect(questions.data).toHaveLength(2);
    expect(questions.data?.[0]?.question_number).toBe("1");
    expect(questions.data?.[0]?.question_text).toContain("definition of momentum");
    expect(questions.data?.[0]?.rubric_notes).toContain("mass times velocity");
    expect(questions.data?.[1]?.max_marks).toBe(5);
    expect(questions.data?.every((row) => row.is_selected === true)).toBe(true);

    const usageAfterFirst = await service
      .from("teacher_question_usage")
      .select("question_bank_question_id, assignment_count")
      .eq("teacher_id", teacher.teacherId)
      .order("question_bank_question_id", { ascending: true });
    expect(usageAfterFirst.error).toBeNull();
    expect(usageAfterFirst.data).toHaveLength(2);
    expect(usageAfterFirst.data?.every((row) => row.assignment_count === 1)).toBe(true);

    mockTeacherSession(teacher);
    const second = await createAssignmentFromBank({
      title: "Momentum redo",
      subject: topic.subject,
      topicId: topic.id,
      questionIds: [questionA.id, questionB.id],
    });

    expect(second.ok).toBe(true);
    if (!second.ok) return;
    createdAssignmentIds.add(second.assignmentId);

    const usageAfterSecond = await service
      .from("teacher_question_usage")
      .select("question_bank_question_id, assignment_count")
      .eq("teacher_id", teacher.teacherId)
      .order("question_bank_question_id", { ascending: true });
    expect(usageAfterSecond.error).toBeNull();
    expect(usageAfterSecond.data).toHaveLength(2);
    expect(usageAfterSecond.data?.every((row) => row.assignment_count === 2)).toBe(true);
  });

  it("listTopicQuestions returns only questions with mark scheme, unseen first, with seen flag", async () => {
    const teacher = await createTeacher();
    const topic = await createTopic();
    const seenQ = await createQuestion({ topicId: topic.id, label: "Seen" });
    const unseenA = await createQuestion({ topicId: topic.id, label: "Unseen A" });
    const unseenB = await createQuestion({ topicId: topic.id, label: "Unseen B" });
    const longText = `Searchable start ${"x".repeat(700)} hidden tail`;
    const longQuestion = await createQuestion({
      topicId: topic.id,
      label: "Long OCR",
      questionText: longText,
    });
    // Empty mark scheme — should be excluded
    const noMs = await createQuestion({ topicId: topic.id, label: "No MS", markSchemeText: "" });

    await service.rpc("record_teacher_question_usage", {
      p_teacher_id: teacher.teacherId,
      p_question_ids: [seenQ.id],
    });

    const result = await listTopicQuestions({
      teacherId: teacher.teacherId,
      topicId: topic.id,
    });

    const ids = result.map((q) => q.id);

    expect(ids).not.toContain(noMs.id);

    const seenIdx = ids.indexOf(seenQ.id);
    const unseenAIdx = ids.indexOf(unseenA.id);
    const unseenBIdx = ids.indexOf(unseenB.id);
    expect(unseenAIdx).toBeGreaterThanOrEqual(0);
    expect(unseenBIdx).toBeGreaterThanOrEqual(0);
    expect(seenIdx).toBeGreaterThan(unseenAIdx);
    expect(seenIdx).toBeGreaterThan(unseenBIdx);

    const seenItem = result.find((q) => q.id === seenQ.id);
    expect(seenItem?.seen).toBe(true);
    const unseenItem = result.find((q) => q.id === unseenA.id);
    expect(unseenItem?.seen).toBe(false);
    const longItem = result.find((q) => q.id === longQuestion.id);
    expect(longItem?.text).toHaveLength(500);
    expect(longItem?.text).toContain("Searchable start");
    expect(longItem?.text).not.toContain("hidden tail");
  });

  it("listTopicQuestions returns a stable order across identical calls", async () => {
    const teacher = await createTeacher();
    const topic = await createTopic();
    await createQuestion({ topicId: topic.id, label: "Q1" });
    await createQuestion({ topicId: topic.id, label: "Q2" });
    await createQuestion({ topicId: topic.id, label: "Q3" });

    const first = await listTopicQuestions({ teacherId: teacher.teacherId, topicId: topic.id });
    const second = await listTopicQuestions({ teacherId: teacher.teacherId, topicId: topic.id });
    expect(first.map((q) => q.id)).toEqual(second.map((q) => q.id));
  });

  it("listTopicQuestions tray order is preserved through createAssignmentFromBank", async () => {
    const teacher = await createTeacher();
    const topic = await createTopic({ topic_name: "Order test" });
    const q1 = await createQuestion({ topicId: topic.id, label: "Q1", maxMarks: 3 });
    const q2 = await createQuestion({ topicId: topic.id, label: "Q2", maxMarks: 5 });
    const q3 = await createQuestion({ topicId: topic.id, label: "Q3", maxMarks: 2 });

    mockTeacherSession(teacher);

    // Reversed order from browse
    const result = await createAssignmentFromBank({
      title: "Order check",
      subject: topic.subject,
      topicId: topic.id,
      questionIds: [q3.id, q1.id, q2.id],
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    createdAssignmentIds.add(result.assignmentId);

    const questions = await service
      .from("assignment_questions")
      .select("question_text, display_order")
      .eq("assignment_id", result.assignmentId)
      .order("display_order", { ascending: true });

    expect(questions.error).toBeNull();
    expect(questions.data).toHaveLength(3);
    // First in tray (q3) must be first in display_order
    expect(questions.data?.[0]?.question_text).toContain("Q3");
    expect(questions.data?.[1]?.question_text).toContain("Q1");
    expect(questions.data?.[2]?.question_text).toContain("Q2");
  });

  it("listTopicQuestionsAction requires auth and returns same results as listTopicQuestions", async () => {
    const teacher = await createTeacher();
    const topic = await createTopic();
    const q1 = await createQuestion({ topicId: topic.id, label: "Q1" });
    const q2 = await createQuestion({ topicId: topic.id, label: "Q2" });
    // No mark scheme → should be excluded
    const noMsInsert = await service
      .from("question_bank_questions")
      .insert({
        topic_id: topic.id,
        board: "Edexcel",
        subject: "Physics",
        question_text: "No MS.",
        mark_scheme_text: null,
        max_marks: 2,
        source_meta: { question_label: "NoMS" },
        source_key: `seed/${randomUUID()}`,
        status: "active",
      })
      .select("id")
      .single();
    expect(noMsInsert.error).toBeNull();
    createdQuestionIds.add((noMsInsert.data as { id: string }).id);

    await service.rpc("record_teacher_question_usage", {
      p_teacher_id: teacher.teacherId,
      p_question_ids: [q2.id],
    });

    // Without session — should throw
    requireSessionMock.mockRejectedValue(new Error("not signed in"));
    const unauthed = await listTopicQuestionsAction({ topicId: topic.id });
    expect(unauthed.ok).toBe(false);

    // With valid teacher session
    mockTeacherSession(teacher);
    const result = await listTopicQuestionsAction({ topicId: topic.id });
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const ids = result.questions.map((q) => q.id);
    expect(ids).toContain(q1.id);
    expect(ids).toContain(q2.id);
    expect(ids).not.toContain((noMsInsert.data as { id: string }).id);

    const q1Item = result.questions.find((q) => q.id === q1.id);
    const q2Item = result.questions.find((q) => q.id === q2.id);
    expect(q1Item?.seen).toBe(false);
    expect(q2Item?.seen).toBe(true);
    // Unseen first
    expect(ids.indexOf(q1.id)).toBeLessThan(ids.indexOf(q2.id));
  });

  it("student cannot read question_bank_questions, while a teacher can", async () => {
    const teacher = await createTeacher();
    const student = await createStudent();
    const topic = await createTopic();
    await createQuestion({ topicId: topic.id, label: "Q1" });

    const teacherRows = await teacher.client.from("question_bank_questions").select("id, mark_scheme_text");
    expect(teacherRows.error).toBeNull();
    expect((teacherRows.data ?? []).length).toBeGreaterThan(0);

    const studentRows = await student.client.from("question_bank_questions").select("id");
    if (studentRows.error) {
      expect(studentRows.error.message.length).toBeGreaterThan(0);
    } else {
      expect(studentRows.data ?? []).toHaveLength(0);
    }
  });
});
