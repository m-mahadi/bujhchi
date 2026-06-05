import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { assignments } from "@bujhchi/domain";
import type { Database } from "@bujhchi/db";
import { seedStudent } from "../../../packages/db/seeds/index.js";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { handleSelfPracticeSetupJob } from "../src/self-practice-setup-worker/handler.js";
import { runSelfPracticeSetupWorkerOnce } from "../src/self-practice-setup-worker/run-once.js";
import type { ExtractFn } from "../src/self-practice-setup-worker/types.js";
import { createServiceClient } from "../src/lib/supabase.js";

type Client = SupabaseClient<Database>;

const repoRoot = fileURLToPath(new URL("../../..", import.meta.url));

const createdSessionIds = new Set<string>();
const createdPackIds = new Set<string>();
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
  for (const id of createdPackIds) {
    await service.from("paper_packs").delete().eq("id", id);
  }
  for (const id of createdStudentIds) {
    await service.from("students").delete().eq("id", id);
  }
  for (const id of createdAuthUserIds) {
    await service.auth.admin.deleteUser(id);
  }
  createdSessionIds.clear();
  createdPackIds.clear();
  createdStudentIds.clear();
  createdAuthUserIds.clear();
});

async function newStudent(): Promise<{ id: string; authUserId: string; token: string }> {
  const { student, authToken } = await seedStudent();
  createdStudentIds.add(student.id);
  createdAuthUserIds.add(student.auth_user_id);
  return { id: student.id, authUserId: student.auth_user_id, token: authToken };
}

async function insertSession(input: {
  studentId: string;
  fundingType: "trial" | "paid_pack";
  paperPackId?: string;
  setupStatus?: "pending" | "setup_complete";
}): Promise<string> {
  const { data, error } = await service
    .from("self_practice_sessions")
    .insert({
      student_id: input.studentId,
      funding_type: input.fundingType,
      paper_pack_id: input.paperPackId ?? null,
      setup_status: input.setupStatus ?? "pending",
      qp_storage_path: `students/${input.studentId}/self-practice/x/question-paper/qp.pdf`,
      ms_storage_path: `students/${input.studentId}/self-practice/x/mark-scheme/ms.pdf`,
      subject: "Physics",
      board: "Cambridge",
      paper_code: "Paper 4",
    })
    .select("id")
    .single();
  if (error || !data) {
    throw new Error(error?.message ?? "failed to insert session");
  }
  createdSessionIds.add(data.id);
  return data.id;
}

async function seedPaperPack(studentId: string, remaining: number): Promise<string> {
  const { data, error } = await service
    .from("paper_packs")
    .insert({
      student_id: studentId,
      papers_purchased: remaining,
      papers_remaining: remaining,
      expires_at: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
      status: "active",
    })
    .select("id")
    .single();
  if (error || !data) {
    throw new Error(error?.message ?? "failed to seed paper pack");
  }
  createdPackIds.add(data.id);
  return data.id;
}

const threeQuestionExtract: ExtractFn = async (input) => ({
  assignment_id: input.assignment_id,
  questions: [1, 2, 3].map((n) => ({
    display_order: n,
    question_number: String(n),
    context_text: null,
    question_text: `Question ${n} text`,
    max_marks: 4,
    raw_page_numbers: [n],
    context_page_numbers: [n],
    context_regions: [{ page_number: n, kind: "question" as const }],
    context_document: {
      storage_path: input.question_paper_storage_path,
      source_file_kind: "question_paper" as const,
      page_numbers: [n],
      regions: [{ page_number: n, kind: "question" as const }],
      page_count: 1,
      mime_type: "application/pdf" as const,
    },
    mark_scheme_text: `Mark scheme ${n}`,
  })),
  needs_review: false,
  pages_processed: 3,
  estimated_cost_paisa: 0,
});

function authedClient(token: string): Client {
  return createClient<Database>(
    process.env.SUPABASE_URL!,
    process.env.SUPABASE_ANON_KEY!,
    {
      auth: { autoRefreshToken: false, persistSession: false },
      global: { headers: { Authorization: `Bearer ${token}` } },
    },
  );
}

describe("self-practice setup worker", () => {
  it("caps a trial to two questions and keeps mark schemes out of the student row", async () => {
    const student = await newStudent();
    const sessionId = await insertSession({ studentId: student.id, fundingType: "trial" });

    const result = await handleSelfPracticeSetupJob(
      { supabase: service, extract: threeQuestionExtract },
      { session_id: sessionId },
    );
    expect(result.kind).toBe("success");

    const session = await service
      .from("self_practice_sessions")
      .select("setup_status, extracted_questions")
      .eq("id", sessionId)
      .single();
    expect(session.data?.setup_status).toBe("setup_complete");
    const questions = session.data?.extracted_questions as Array<Record<string, unknown>>;
    expect(questions).toHaveLength(2);
    for (const q of questions) {
      expect(q).not.toHaveProperty("mark_scheme_text");
      expect(q.question_text).toEqual(expect.any(String));
    }

    const snapshot = await service
      .from("self_practice_grading_snapshots")
      .select("per_question")
      .eq("self_practice_session_id", sessionId)
      .single();
    const perQuestion = snapshot.data?.per_question as Array<Record<string, unknown>>;
    expect(perQuestion).toHaveLength(2);
    expect(perQuestion[0]).toHaveProperty("mark_scheme_text");
  });

  it("consumes exactly one pack paper on a paid setup (no trial cap)", async () => {
    const student = await newStudent();
    const packId = await seedPaperPack(student.id, 3);
    const sessionId = await insertSession({
      studentId: student.id,
      fundingType: "paid_pack",
      paperPackId: packId,
    });

    const result = await handleSelfPracticeSetupJob(
      { supabase: service, extract: threeQuestionExtract },
      { session_id: sessionId },
    );
    expect(result.kind).toBe("success");

    const pack = await service
      .from("paper_packs")
      .select("papers_remaining")
      .eq("id", packId)
      .single();
    expect(pack.data?.papers_remaining).toBe(2);

    const snapshot = await service
      .from("self_practice_grading_snapshots")
      .select("per_question")
      .eq("self_practice_session_id", sessionId)
      .single();
    expect((snapshot.data?.per_question as unknown[]).length).toBe(3);
  });

  it("skips a session that is no longer pending", async () => {
    const student = await newStudent();
    const sessionId = await insertSession({
      studentId: student.id,
      fundingType: "trial",
      setupStatus: "setup_complete",
    });

    const result = await handleSelfPracticeSetupJob(
      { supabase: service, extract: threeQuestionExtract },
      { session_id: sessionId },
    );
    expect(result).toMatchObject({ kind: "skip", reason: "not_pending" });
  });

  it("marks setup_failed on a non-retryable failure without burning the trial", async () => {
    const student = await newStudent();
    // Simulate a trial already consumed at create time.
    await service.from("students").update({ has_used_trial: true }).eq("id", student.id);
    const sessionId = await insertSession({ studentId: student.id, fundingType: "trial" });

    // Enqueue through the student's own RPC (current_student_id from JWT).
    const start = await authedClient(student.token).rpc("student_start_self_practice_setup", {
      p_session_id: sessionId,
    });
    expect(start.error).toBeNull();

    const failingExtract: ExtractFn = async () => {
      throw new assignments.ExtractMaterialsError("INVALID_INPUT");
    };

    const summary = await runSelfPracticeSetupWorkerOnce({
      supabase: service,
      extract: failingExtract,
    });
    expect(summary.setups_failed).toBe(1);

    const session = await service
      .from("self_practice_sessions")
      .select("setup_status")
      .eq("id", sessionId)
      .single();
    expect(session.data?.setup_status).toBe("setup_failed");

    const studentRow = await service
      .from("students")
      .select("has_used_trial")
      .eq("id", student.id)
      .single();
    expect(studentRow.data?.has_used_trial).toBe(true);
  });
});
