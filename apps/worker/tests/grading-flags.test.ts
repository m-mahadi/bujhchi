import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";

import type { Database } from "@bujhchi/db";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { seedTeacher } from "../../../packages/db/seeds/index.js";
import {
  REAL_GRADING_FLAG_KEY,
  isGradingKillSwitchOn,
  isRealGradingEnabledFor,
} from "../src/grading-worker/feature-flags.js";
import { recordProviderCall } from "../src/grading-worker/provider-call-recorder.js";

type Client = SupabaseClient<Database>;

const repoRoot = fileURLToPath(new URL("../../..", import.meta.url));
let service: Client;
let supabaseUrl: string;

function ensureEnv(): void {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    const raw = execFileSync("cmd.exe", ["/d", "/s", "/c", "pnpm exec supabase status -o json"], {
      cwd: repoRoot,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
    const s = JSON.parse(raw.slice(raw.indexOf("{"))) as {
      API_URL: string;
      ANON_KEY: string;
      SERVICE_ROLE_KEY: string;
    };
    process.env.SUPABASE_URL = s.API_URL;
    process.env.NEXT_PUBLIC_SUPABASE_URL = s.API_URL;
    process.env.SUPABASE_ANON_KEY = s.ANON_KEY;
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = s.ANON_KEY;
    process.env.SUPABASE_SERVICE_ROLE_KEY = s.SERVICE_ROLE_KEY;
  }
  supabaseUrl = process.env.SUPABASE_URL ?? "http://127.0.0.1:54321";
}

beforeAll(() => {
  ensureEnv();
  service = createClient<Database>(supabaseUrl, process.env.SUPABASE_SERVICE_ROLE_KEY ?? "", {
    auth: { autoRefreshToken: false, persistSession: false },
  });
});

afterEach(() => {
  delete process.env.USE_REAL_GRADING;
  delete process.env.AI_GRADING_KILL_SWITCH;
});

describe("isRealGradingEnabledFor", () => {
  it("is false with no flag, true when the real_grading flag is enabled, false when disabled", async () => {
    const { teacher } = await seedTeacher();
    expect(await isRealGradingEnabledFor(service, teacher.id)).toBe(false);

    await service
      .from("teacher_feature_flags")
      .insert({ teacher_id: teacher.id, flag_key: REAL_GRADING_FLAG_KEY, enabled: true });
    expect(await isRealGradingEnabledFor(service, teacher.id)).toBe(true);

    await service
      .from("teacher_feature_flags")
      .update({ enabled: false })
      .eq("teacher_id", teacher.id)
      .eq("flag_key", REAL_GRADING_FLAG_KEY);
    expect(await isRealGradingEnabledFor(service, teacher.id)).toBe(false);
  });

  it("is true for any teacher when USE_REAL_GRADING=true", async () => {
    const { teacher } = await seedTeacher();
    process.env.USE_REAL_GRADING = "true";
    expect(await isRealGradingEnabledFor(service, teacher.id)).toBe(true);
  });
});

describe("isGradingKillSwitchOn", () => {
  it("reflects AI_GRADING_KILL_SWITCH", () => {
    expect(isGradingKillSwitchOn()).toBe(false);
    process.env.AI_GRADING_KILL_SWITCH = "true";
    expect(isGradingKillSwitchOn()).toBe(true);
    process.env.AI_GRADING_KILL_SWITCH = "false";
    expect(isGradingKillSwitchOn()).toBe(false);
  });
});

describe("recordProviderCall", () => {
  it("inserts a round-trippable ai_provider_calls row for a seeded teacher", async () => {
    const { teacher } = await seedTeacher();
    const requestId = randomUUID();
    const record = recordProviderCall(service);
    await record({
      feature: "assignment_grading",
      status: "succeeded",
      provider: "vertex",
      model_id: "gemini-2.5-flash",
      prompt_version: "v1",
      input_token_count: 1200,
      output_token_count: 300,
      image_count: 2,
      estimated_cost_micros: 4200,
      cost_currency: "USD",
      latency_ms: 250,
      request_id: requestId,
      worker_job_id: null,
      teacher_id: teacher.id,
      student_id: null,
      batch_id: null,
      assignment_delivery_id: null,
      batch_processing_run_id: null,
      answer_upload_id: null,
      error_message: null,
    });

    const row = await service
      .from("ai_provider_calls")
      .select("feature, status, provider, model_id, input_token_count, output_token_count, image_count, estimated_cost_micros, cost_currency, teacher_id")
      .eq("request_id", requestId)
      .single();
    expect(row.error).toBeNull();
    expect(row.data?.feature).toBe("assignment_grading");
    expect(row.data?.status).toBe("succeeded");
    expect(row.data?.provider).toBe("vertex");
    expect(row.data?.input_token_count).toBe(1200);
    expect(row.data?.output_token_count).toBe(300);
    expect(row.data?.image_count).toBe(2);
    expect(Number(row.data?.estimated_cost_micros)).toBe(4200);
    expect(row.data?.cost_currency).toBe("USD");
    expect(row.data?.teacher_id).toBe(teacher.id);
  });
});
