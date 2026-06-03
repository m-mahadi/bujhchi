import { execSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { POST as registerPushToken } from "../src/app/api/v1/push/register/route";

type Actor = {
  authUserId: string;
  email: string;
  accessToken: string;
  role: "teacher" | "student";
};

const PASSWORD = "Passw0rd!123";
const TEST_ORIGIN = "http://localhost";

let service: SupabaseClient;
let anon: SupabaseClient;
let authUserIds: string[] = [];
let ipCounter = 10;

function ensureSupabaseEnv() {
  if (
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.SUPABASE_SERVICE_ROLE_KEY &&
    process.env.SUPABASE_ANON_KEY &&
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  ) {
    return;
  }

  const rawStatus = execSync("pnpm exec supabase status -o json", { encoding: "utf8" });
  const jsonStart = rawStatus.indexOf("{");
  if (jsonStart === -1) {
    throw new Error("Supabase status did not return JSON.");
  }
  const status = JSON.parse(rawStatus.slice(jsonStart)) as Record<string, string>;
  process.env.NEXT_PUBLIC_SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? status.API_URL;
  process.env.SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? status.SERVICE_ROLE_KEY;
  process.env.SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY ?? status.ANON_KEY;
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? status.ANON_KEY;
}

function supabaseClient(key: string) {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, {
    auth: { autoRefreshToken: false, detectSessionInUrl: false, persistSession: false },
  });
}

beforeAll(() => {
  ensureSupabaseEnv();
  service = supabaseClient(process.env.SUPABASE_SERVICE_ROLE_KEY!);
  anon = supabaseClient(process.env.SUPABASE_ANON_KEY!);
});

beforeEach(() => {
  authUserIds = [];
});

afterEach(async () => {
  for (const id of authUserIds) {
    // push_tokens cascade on auth.users delete.
    await service.auth.admin.deleteUser(id);
  }
});

async function createActor(role: "teacher" | "student"): Promise<Actor> {
  const email = `push-${role}-${randomUUID()}@example.test`;
  const { data: created, error: createError } = await service.auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
  });
  expect(createError).toBeNull();
  const authUserId = created.user?.id;
  if (!authUserId) {
    throw new Error("Expected admin createUser to return a user id.");
  }
  authUserIds.push(authUserId);

  const { error: identityError } = await service.rpc("create_signup_identity", {
    p_auth_user_id: authUserId,
    p_role: role,
    p_full_name: `${role} push test`,
    p_email: email,
  });
  expect(identityError).toBeNull();

  const { data: signedIn, error: signInError } = await anon.auth.signInWithPassword({
    email,
    password: PASSWORD,
  });
  expect(signInError).toBeNull();
  const accessToken = signedIn.session?.access_token;
  if (!accessToken) {
    throw new Error("Expected signInWithPassword to return a session.");
  }

  return { authUserId, email, accessToken, role };
}

function nextForwardedFor() {
  ipCounter += 1;
  if (ipCounter > 250) ipCounter = 11;
  return `203.0.113.${ipCounter}`;
}

function postRegister(actor: Actor | null, body: unknown) {
  const headers = new Headers({
    "content-type": "application/json",
    "x-forwarded-for": nextForwardedFor(),
  });
  if (actor) {
    headers.set("authorization", `Bearer ${actor.accessToken}`);
  }
  const request = new Request(`${TEST_ORIGIN}/api/v1/push/register`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
  return registerPushToken(request);
}

async function bodyOf(response: Response) {
  const text = await response.text();
  return text ? (JSON.parse(text) as unknown) : {};
}

function errorCodeOf(value: unknown): unknown {
  if (!value || typeof value !== "object") return undefined;
  const record = value as Record<string, unknown>;
  if (typeof record.code === "string") return record.code;
  if (record.error) return errorCodeOf(record.error);
  return undefined;
}

describe("push token registration API", () => {
  it("upserts a token for an active teacher, updating on conflict", async () => {
    const teacher = await createActor("teacher");
    const token = `ExponentPushToken[${randomUUID()}]`;

    const first = await postRegister(teacher, {
      expo_push_token: token,
      platform: "android",
      app_version: "1.0.0",
    });
    expect(first.status).toBe(200);
    expect(await bodyOf(first)).toEqual({ ok: true });

    const second = await postRegister(teacher, {
      expo_push_token: token,
      platform: "ios",
      app_version: "1.2.0",
    });
    expect(second.status).toBe(200);

    const rows = await service
      .from("push_tokens")
      .select("platform, app_version")
      .eq("user_id", teacher.authUserId);
    expect(rows.error).toBeNull();
    // Same (user_id, token) → single row, updated to the latest values.
    expect(rows.data).toHaveLength(1);
    expect(rows.data![0]!.platform).toBe("ios");
    expect(rows.data![0]!.app_version).toBe("1.2.0");
  });

  it("registers a token for an active student", async () => {
    const student = await createActor("student");
    const response = await postRegister(student, {
      expo_push_token: `ExponentPushToken[${randomUUID()}]`,
      platform: "ios",
      app_version: "2.0.0",
    });
    expect(response.status).toBe(200);
    expect(await bodyOf(response)).toEqual({ ok: true });
  });

  it("returns 422 on an empty token", async () => {
    const teacher = await createActor("teacher");
    const response = await postRegister(teacher, {
      expo_push_token: "",
      platform: "android",
      app_version: "1.0.0",
    });
    expect(response.status).toBe(422);
    expect(errorCodeOf(await bodyOf(response))).toBe("VALIDATION_FAILED");
  });

  it("returns 422 on a bad platform", async () => {
    const teacher = await createActor("teacher");
    const response = await postRegister(teacher, {
      expo_push_token: `ExponentPushToken[${randomUUID()}]`,
      platform: "web",
      app_version: "1.0.0",
    });
    expect(response.status).toBe(422);
    expect(errorCodeOf(await bodyOf(response))).toBe("VALIDATION_FAILED");
  });

  it("returns 422 on an empty app_version", async () => {
    const teacher = await createActor("teacher");
    const response = await postRegister(teacher, {
      expo_push_token: `ExponentPushToken[${randomUUID()}]`,
      platform: "android",
      app_version: "",
    });
    expect(response.status).toBe(422);
    expect(errorCodeOf(await bodyOf(response))).toBe("VALIDATION_FAILED");
  });

  it("rejects an unauthenticated request", async () => {
    const response = await postRegister(null, {
      expo_push_token: `ExponentPushToken[${randomUUID()}]`,
      platform: "android",
      app_version: "1.0.0",
    });
    expect(response.status).toBe(401);
    expect(errorCodeOf(await bodyOf(response))).toBe("UNAUTHORIZED");
  });
});
