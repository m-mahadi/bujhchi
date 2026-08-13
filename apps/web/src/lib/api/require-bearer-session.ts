import type { Database } from "@bujhchi/db";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { isFounderAdmin } from "../auth/founder-admin";
import { resolveAppRole, type AppRole } from "../auth/role";

type Client = SupabaseClient<Database>;

function requireEnv(names: string[]): string {
  for (const name of names) {
    const value = process.env[name];
    if (value) return value;
  }

  throw new Error(`${names[0]} is required.`);
}

function extractBearerToken(request: Request): string | null {
  const header = request.headers.get("authorization");
  if (!header?.startsWith("Bearer ")) {
    return null;
  }

  const token = header.slice("Bearer ".length).trim();
  return token.length > 0 ? token : null;
}

export type BearerSessionResult =
  | {
      ok: true;
      supabase: Client;
      userId: string;
      role: AppRole;
      teacherId: string;
    }
  | { ok: false; reason: "unauthorized" | "forbidden" };

export type BearerStudentSessionResult =
  | {
      ok: true;
      supabase: Client;
      userId: string;
      role: "student";
      studentId: string;
    }
  | { ok: false; reason: "unauthorized" | "forbidden" };

export async function requireBearerStudentSession(
  request: Request,
): Promise<BearerStudentSessionResult> {
  const token = extractBearerToken(request);
  if (!token) {
    return { ok: false, reason: "unauthorized" };
  }

  const supabase = createClient<Database>(
    requireEnv(["NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_URL"]),
    requireEnv(["NEXT_PUBLIC_SUPABASE_ANON_KEY", "SUPABASE_ANON_KEY"]),
    {
      auth: { autoRefreshToken: false, persistSession: false },
      global: { headers: { Authorization: `Bearer ${token}` } },
    },
  );

  const session = await resolveAppRole(supabase);
  if (!session || session.role !== "student") {
    return { ok: false, reason: session ? "forbidden" : "unauthorized" };
  }

  const student = await supabase
    .from("students")
    .select("id")
    .eq("auth_user_id", session.userId)
    .maybeSingle();

  if (student.error) {
    throw student.error;
  }

  if (!student.data?.id) {
    return { ok: false, reason: "forbidden" };
  }

  return {
    ok: true,
    supabase,
    userId: session.userId,
    role: "student",
    studentId: student.data.id,
  };
}

export type BearerAdminSessionResult =
  | {
      ok: true;
      supabase: Client;
      userId: string;
      role: "admin";
      adminUserId: string;
    }
  | { ok: false; reason: "unauthorized" | "forbidden" };

export async function requireBearerAdminSession(
  request: Request,
): Promise<BearerAdminSessionResult> {
  const token = extractBearerToken(request);
  if (!token) {
    return { ok: false, reason: "unauthorized" };
  }

  const supabase = createClient<Database>(
    requireEnv(["NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_URL"]),
    requireEnv(["NEXT_PUBLIC_SUPABASE_ANON_KEY", "SUPABASE_ANON_KEY"]),
    {
      auth: { autoRefreshToken: false, persistSession: false },
      global: { headers: { Authorization: `Bearer ${token}` } },
    },
  );

  const session = await resolveAppRole(supabase);
  if (!session || session.role !== "admin") {
    return { ok: false, reason: session ? "forbidden" : "unauthorized" };
  }

  const admin = await supabase
    .from("admin_users")
    .select("id, email")
    .eq("auth_user_id", session.userId)
    .eq("status", "active")
    .maybeSingle();

  if (admin.error) {
    throw admin.error;
  }

  if (!admin.data?.id) {
    return { ok: false, reason: "forbidden" };
  }

  // Founder-only: even an active admin row may not mutate unless its email is on
  // the ADMIN_OWNER_EMAILS allowlist (fail-closed in production).
  if (!isFounderAdmin(admin.data.email)) {
    return { ok: false, reason: "forbidden" };
  }

  return {
    ok: true,
    supabase,
    userId: session.userId,
    role: "admin",
    adminUserId: admin.data.id,
  };
}

export async function requireBearerTeacherSession(
  request: Request,
  allow: AppRole[] = ["teacher", "admin"],
): Promise<BearerSessionResult> {
  const token = extractBearerToken(request);
  if (!token) {
    return { ok: false, reason: "unauthorized" };
  }

  const supabase = createClient<Database>(
    requireEnv(["NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_URL"]),
    requireEnv(["NEXT_PUBLIC_SUPABASE_ANON_KEY", "SUPABASE_ANON_KEY"]),
    {
      auth: { autoRefreshToken: false, persistSession: false },
      global: { headers: { Authorization: `Bearer ${token}` } },
    },
  );

  const session = await resolveAppRole(supabase);
  if (!session || !allow.includes(session.role)) {
    return { ok: false, reason: session ? "forbidden" : "unauthorized" };
  }

  const teacher = await supabase
    .from("teachers")
    .select("id")
    .eq("auth_user_id", session.userId)
    .maybeSingle();

  if (teacher.error) {
    throw teacher.error;
  }

  if (!teacher.data?.id) {
    return { ok: false, reason: "forbidden" };
  }

  return {
    ok: true,
    supabase,
    userId: session.userId,
    role: session.role,
    teacherId: teacher.data.id,
  };
}
