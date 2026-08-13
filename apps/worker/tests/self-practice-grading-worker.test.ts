import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import type { Database, Json } from "@bujhchi/db";
import type { Grader } from "@bujhchi/types";
import { seedStudent } from "../../../packages/db/seeds/index.js";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { runSelfPracticeGradingWorkerOnce } from "../src/self-practice-grading-worker/run-once.js";
import { createServiceClient } from "../src/lib/supabase.js";

type Client = SupabaseClient<Database>;

const repoRoot = fileURLToPath(new URL("../../..", import.meta.url));

const createdSessionIds = new Set<string>();
const createdStudentIds = new Set<string>();
const createdAuthUserIds = new Set<string>();

let service: Client;

function ensureSupabaseEnv(): void {
  if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
    process.env.SUPABASE_URL =
      process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://127.0.0.1:54321";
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
  process.env.SUPABASE_URL ??= status.API_URL;
  process.env.NEXT_PUBLIC_SUPABASE_URL ??= status.API_URL;
  process.env.SUPABASE_ANON_KEY ??= status.ANON_KEY;
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= status.ANON_KEY;
  process.env.SUPABASE_SERVICE_ROLE_KEY ??= status.SERVICE_ROLE_KEY;
}

beforeAll(() => {
  ensureSupabaseEnv();
  service = createServiceClient();
});

afterEach(async () => {
  for (const id of createdSessionIds) {
    await service.from("self_practice_sessions").delete().eq("id", id);
  }
  for (const id of createdStudentIds) {
    await service.from("students").delete().eq("id", id);
  }
  for (const id of createdAuthUserIds) {
    await service.auth.admin.deleteUser(id);
  }
  createdSessionIds.clear();
  createdStudentIds.clear();
  createdAuthUserIds.clear();
});

async function newStudent(): Promise<{ id: string; token: string }> {
  const { student, authToken } = await seedStudent();
  createdStudentIds.add(student.id);
  createdAuthUserIds.add(student.auth_user_id);
  return { id: student.id, token: authToken };
}

async function insertReadySession(studentId: string): Promise<string> {
  const { data, error } = await service
    .from("self_practice_sessions")
    .insert({
      student_id: studentId,
      funding_type: "trial",
      setup_status: "setup_complete",
      status: "active",
      qp_storage_path: `students/${studentId}/self-practice/x/question-paper/qp.pdf`,
      ms_storage_path: `students/${studentId}/self-practice/x/mark-scheme/ms.pdf`,
      subject: "Physics",
      board: "Cambridge",
      paper_code: "Paper 4",
      extracted_questions: [
        {
          display_order: 1,
          question_number: "1",
          question_text: "State Newton's first law.",
          max_marks: 4,
          context_document_storage_path: null,
          context_page_numbers: [1],
        },
      ] as unknown as Json,
    })
    .select("id")
    .single();
  if (error || !data) {
    throw new Error(error?.message ?? "failed to insert session");
  }
  createdSessionIds.add(data.id);

  const snapshot = await service.from("self_practice_grading_snapshots").insert({
    self_practice_session_id: data.id,
    per_question: [
      { question_number: "1", mark_scheme_text: "1 mark per correct point.", max_marks: 4 },
    ] as unknown as Json,
  });
  if (snapshot.error) {
    throw new Error(snapshot.error.message);
  }
  return data.id;
}

function authedClient(token: string): Client {
  return createClient<Database>(process.env.SUPABASE_URL!, process.env.SUPABASE_ANON_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
}

async function initiateAndFinalize(
  token: string,
  sessionId: string,
): Promise<string> {
  const client = authedClient(token);
  const initiate = await client.rpc("student_initiate_self_practice_answer_upload", {
    p_session_id: sessionId,
    p_question_number: "1",
    p_page_count: 1,
  });
  if (initiate.error || !initiate.data?.[0]) {
    throw new Error(initiate.error?.message ?? "initiate failed");
  }
  const answerUploadId = initiate.data[0].answer_upload_id;
  const finalize = await client.rpc("student_finalize_self_practice_answer_upload", {
    p_answer_upload_id: answerUploadId,
    p_pages_uploaded: 1,
  });
  if (finalize.error) {
    throw new Error(finalize.error.message);
  }
  return answerUploadId;
}

const oneByteFetcher = async (): Promise<Buffer[]> => [Buffer.from([0xff, 0xd8, 0xff])];

const blankGrader: Grader = async () => ({
  outcome_type: "blank",
  marks_awarded: 0,
  max_marks: 4,
  feedback_student: "No answer detected.",
  feedback_teacher: "Blank page.",
  tags: [],
  subpart_breakdown: [],
  raw_model_output: {},
  confidence_score: 0.9,
});

describe("self-practice grading worker", () => {
  it("grades an uploaded answer and releases the result immediately", async () => {
    const student = await newStudent();
    const sessionId = await insertReadySession(student.id);
    const answerUploadId = await initiateAndFinalize(student.token, sessionId);

    const summary = await runSelfPracticeGradingWorkerOnce({
      supabase: service,
      imageFetcher: oneByteFetcher,
    });
    // The shared self_practice_grading_jobs queue may carry jobs from other
    // tests; assert this answer was processed (the behavioral contract is the
    // released grade below), not an exact queue-drain count.
    expect(summary.messages_acked).toBeGreaterThanOrEqual(1);

    const grade = await service
      .from("self_practice_grade_results")
      .select("awarded_marks, max_marks, results_released_at, student_feedback")
      .eq("self_practice_answer_upload_id", answerUploadId)
      .single();
    expect(grade.error).toBeNull();
    expect(grade.data?.results_released_at).toEqual(expect.any(String));
    expect(grade.data?.awarded_marks).toBeGreaterThanOrEqual(0);
    expect(grade.data?.max_marks).toBe(4);

    const answer = await service
      .from("self_practice_answers")
      .select("status, awarded_marks")
      .eq("self_practice_session_id", sessionId)
      .single();
    expect(answer.data?.status).toBe("graded");
  });

  it("is idempotent — a replayed completion does not write a second grade", async () => {
    const student = await newStudent();
    const sessionId = await insertReadySession(student.id);
    const answerUploadId = await initiateAndFinalize(student.token, sessionId);

    await runSelfPracticeGradingWorkerOnce({ supabase: service, imageFetcher: oneByteFetcher });

    // A redelivered job calls complete again; the RPC must no-op (already settled).
    const replay = await service.rpc("complete_self_practice_grading_job", {
      p_answer_upload_id: answerUploadId,
      p_outcome_type: "graded",
      p_marks_awarded: 4,
      p_student_feedback: "x",
      p_teacher_feedback: "y",
      p_tags: [] as unknown as Json,
      p_subpart_breakdown: [] as unknown as Json,
      p_raw_model_output: {} as unknown as Json,
      p_confidence_score: 0.5,
      p_prompt_version: "v",
      p_model_id: "fake-grade",
    });
    expect(replay.error).toBeNull();
    expect(replay.data?.[0]?.outcome).toBe("already_completed");

    const grades = await service
      .from("self_practice_grade_results")
      .select("id")
      .eq("self_practice_answer_upload_id", answerUploadId);
    expect(grades.data).toHaveLength(1);
  });

  it("records a blank outcome as a released, zero-mark grade", async () => {
    const student = await newStudent();
    const sessionId = await insertReadySession(student.id);
    const answerUploadId = await initiateAndFinalize(student.token, sessionId);

    await runSelfPracticeGradingWorkerOnce({
      supabase: service,
      imageFetcher: oneByteFetcher,
      grader: blankGrader,
    });

    const grade = await service
      .from("self_practice_grade_results")
      .select("awarded_marks, results_released_at")
      .eq("self_practice_answer_upload_id", answerUploadId)
      .single();
    expect(grade.data?.awarded_marks).toBe(0);
    expect(grade.data?.results_released_at).toEqual(expect.any(String));

    const answer = await service
      .from("self_practice_answers")
      .select("status")
      .eq("self_practice_session_id", sessionId)
      .single();
    expect(answer.data?.status).toBe("blank");
  });

  it("drops a superseded (stale) upload without grading it", async () => {
    const student = await newStudent();
    const sessionId = await insertReadySession(student.id);
    const staleUploadId = await initiateAndFinalize(student.token, sessionId);

    // A second initiate supersedes the first upload (is_current = false).
    const client = authedClient(student.token);
    const reinit = await client.rpc("student_initiate_self_practice_answer_upload", {
      p_session_id: sessionId,
      p_question_number: "1",
      p_page_count: 1,
    });
    expect(reinit.error).toBeNull();

    // The first (stale) job is still on the queue. Running the worker should
    // treat it as not_actionable and not write a grade for the stale upload.
    await runSelfPracticeGradingWorkerOnce({ supabase: service, imageFetcher: oneByteFetcher });

    const staleGrade = await service
      .from("self_practice_grade_results")
      .select("id")
      .eq("self_practice_answer_upload_id", staleUploadId);
    expect(staleGrade.data).toHaveLength(0);
  });
});
