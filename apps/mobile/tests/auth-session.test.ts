import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

import type { Database } from "@bujhchi/db";
import { createClient, type SupabaseClient, type SupportedStorage } from "@supabase/supabase-js";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { resolveAppRole } from "../src/lib/auth/role";

type Client = SupabaseClient<Database>;

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const password = "test-password-123";
const createdEmails = new Set<string>();

let service: Client;
let supabaseUrl: string;
let anonKey: string;

/** In-memory storage with the same chunking rules as SecureStore adapter. */
export function createMemoryChunkedStorage(): SupportedStorage {
  const store = new Map<string, string>();
  const CHUNK_SIZE = 2000;
  const PREFIX = "chunked:";

  async function deleteChunks(key: string, manifest: string | null) {
    store.delete(key);
    if (!manifest?.startsWith(PREFIX)) return;
    const count = Number.parseInt(manifest.slice(PREFIX.length), 10);
    for (let i = 0; i < count; i += 1) store.delete(`${key}.${i}`);
  }

  return {
    async getItem(key) {
      const manifest = store.get(key) ?? null;
      if (manifest === null) return null;
      if (!manifest.startsWith(PREFIX)) return manifest;
      const count = Number.parseInt(manifest.slice(PREFIX.length), 10);
      let value = "";
      for (let i = 0; i < count; i += 1) {
        const chunk = store.get(`${key}.${i}`);
        if (chunk === undefined) return null;
        value += chunk;
      }
      return value;
    },
    async setItem(key, value) {
      const existing = store.get(key) ?? null;
      await deleteChunks(key, existing);
      if (value.length <= CHUNK_SIZE) {
        store.set(key, value);
        return;
      }
      const chunkCount = Math.ceil(value.length / CHUNK_SIZE);
      for (let i = 0; i < chunkCount; i += 1) {
        store.set(`${key}.${i}`, value.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE));
      }
      store.set(key, `${PREFIX}${chunkCount}`);
    },
    async removeItem(key) {
      const manifest = store.get(key) ?? null;
      await deleteChunks(key, manifest);
    },
  };
}

function ensureSupabaseEnv(): void {
  if (process.env.SUPABASE_SERVICE_ROLE_KEY && process.env.SUPABASE_ANON_KEY) {
    supabaseUrl = process.env.SUPABASE_URL ?? "http://127.0.0.1:54321";
    anonKey = process.env.SUPABASE_ANON_KEY;
    return;
  }

  const rawStatus =
    process.platform === "win32"
      ? execFileSync("cmd.exe", ["/d", "/s", "/c", "pnpm exec supabase status -o json"], {
          cwd: repoRoot,
          encoding: "utf8",
          stdio: ["ignore", "pipe", "ignore"],
        })
      : execFileSync("pnpm", ["exec", "supabase", "status", "-o json"], {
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
  process.env.SUPABASE_ANON_KEY = status.ANON_KEY;
  process.env.SUPABASE_SERVICE_ROLE_KEY = status.SERVICE_ROLE_KEY;
  supabaseUrl = status.API_URL;
  anonKey = status.ANON_KEY;
}

function serviceClient(): Client {
  return createClient<Database>(supabaseUrl, process.env.SUPABASE_SERVICE_ROLE_KEY ?? "", {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

function mobileClient(storage: SupportedStorage): Client {
  return createClient<Database>(supabaseUrl, anonKey, {
    auth: {
      storage,
      persistSession: true,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

async function createStudent(): Promise<string> {
  const email = `mobile15-${randomUUID().slice(0, 8)}@example.com`;
  createdEmails.add(email);

  const authUser = await service.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  const authUserId = authUser.data.user!.id;

  await service.rpc("create_signup_identity", {
    p_auth_user_id: authUserId,
    p_role: "student",
    p_full_name: "Mobile Test Student",
    p_email: email,
  });

  return email;
}

async function cleanupEmail(email: string): Promise<void> {
  const users = await service.auth.admin.listUsers({ page: 1, perPage: 1000 });
  const match = users.data.users.find((u) => u.email?.toLowerCase() === email.toLowerCase());
  if (!match) return;
  await service.from("students").delete().eq("auth_user_id", match.id);
  await service.from("auth_user_roles").delete().eq("auth_user_id", match.id);
  await service.auth.admin.deleteUser(match.id);
}

beforeAll(() => {
  ensureSupabaseEnv();
  service = serviceClient();
});

afterEach(async () => {
  for (const email of createdEmails) {
    await cleanupEmail(email);
  }
  createdEmails.clear();
});

describe("Block 15 mobile session (emulator substitute)", () => {
  it("sign-in persists session across client restart (mimics SecureStore + cold start)", async () => {
    const storage = createMemoryChunkedStorage();
    const email = await createStudent();

    const clientA = mobileClient(storage);
    const signIn = await clientA.auth.signInWithPassword({ email, password });
    expect(signIn.error).toBeNull();

    const roleA = await resolveAppRole(clientA);
    expect(roleA?.role).toBe("student");

    const clientB = mobileClient(storage);
    const { data } = await clientB.auth.getSession();
    expect(data.session?.access_token).toBeTruthy();

    const roleB = await resolveAppRole(clientB);
    expect(roleB?.role).toBe("student");
  });

  it("logout clears persisted session (mimics Sign out + reopen)", async () => {
    const storage = createMemoryChunkedStorage();
    const email = await createStudent();

    const client = mobileClient(storage);
    await client.auth.signInWithPassword({ email, password });
    await client.auth.signOut();

    const reopened = mobileClient(storage);
    const { data } = await reopened.auth.getSession();
    expect(data.session).toBeNull();
  });

  it("chunks large session payloads like SecureStore adapter", async () => {
    const storage = createMemoryChunkedStorage();
    const big = "x".repeat(5000);
    await storage.setItem("test-key", big);
    expect(await storage.getItem("test-key")).toBe(big);
  });
});
