import { createClient } from "@supabase/supabase-js";
import type { Database } from "@bujhchi/db";

import { errorResponse, getClientIp, jsonResponse, readJson, requestContext } from "../api/http";
import type { RateLimitResult } from "../api/rate-limit";
import { checkRateLimit } from "../api/rate-limit";
import { createServiceSupabaseClient } from "../api/supabase";
import { resolveAppRole } from "../auth/role";

const REGISTER_LIMIT = 60;
const RATE_WINDOW_MS = 60_000;
const PLATFORMS = new Set(["android", "ios"]);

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

interface ParsedRegister {
  expo_push_token: string;
  platform: "android" | "ios";
  app_version: string;
}

function parseRegisterBody(body: unknown): ParsedRegister | null {
  if (!body || typeof body !== "object") {
    return null;
  }
  const candidate = body as Record<string, unknown>;
  const token = candidate.expo_push_token;
  const platform = candidate.platform;
  const appVersion = candidate.app_version;

  if (typeof token !== "string" || token.trim().length === 0) {
    return null;
  }
  if (typeof platform !== "string" || !PLATFORMS.has(platform)) {
    return null;
  }
  if (typeof appVersion !== "string" || appVersion.trim().length === 0) {
    return null;
  }

  return {
    expo_push_token: token.trim(),
    platform: platform as "android" | "ios",
    app_version: appVersion.trim(),
  };
}

export async function handleRegisterPushToken(request: Request): Promise<Response> {
  const context = requestContext(request);
  const rateLimit = checkRateLimit("push:register", getClientIp(request), REGISTER_LIMIT, RATE_WINDOW_MS);

  try {
    return await handle(request, context.requestId, rateLimit);
  } catch {
    return errorResponse("INTERNAL_ERROR", "An unexpected error occurred.", 500, context.requestId, rateLimit);
  }
}

async function handle(
  request: Request,
  requestId: string,
  rateLimit: RateLimitResult,
): Promise<Response> {
  if (!rateLimit.allowed) {
    return errorResponse(
      "RATE_LIMIT_EXCEEDED",
      "Too many requests. Please try again shortly.",
      429,
      requestId,
      rateLimit,
      undefined,
      { "Retry-After": String(rateLimit.retryAfterSeconds ?? 1) },
    );
  }

  const token = extractBearerToken(request);
  if (!token) {
    return errorResponse("UNAUTHORIZED", "Authentication is required.", 401, requestId, rateLimit);
  }

  const authed = createClient<Database>(
    requireEnv(["NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_URL"]),
    requireEnv(["NEXT_PUBLIC_SUPABASE_ANON_KEY", "SUPABASE_ANON_KEY"]),
    {
      auth: { autoRefreshToken: false, persistSession: false },
      global: { headers: { Authorization: `Bearer ${token}` } },
    },
  );

  const session = await resolveAppRole(authed);
  if (!session) {
    return errorResponse("UNAUTHORIZED", "Authentication is required.", 401, requestId, rateLimit);
  }
  if (session.role !== "teacher" && session.role !== "student") {
    return errorResponse(
      "FORBIDDEN",
      "Only teachers and students can register push tokens.",
      403,
      requestId,
      rateLimit,
    );
  }

  const active = await isActiveUser(authed, session.role, session.userId);
  if (!active) {
    return errorResponse(
      "FORBIDDEN",
      "Only active accounts can register push tokens.",
      403,
      requestId,
      rateLimit,
    );
  }

  const rawBody = await readJson(request);
  const parsed = parseRegisterBody(rawBody);
  if (!parsed) {
    return errorResponse(
      "VALIDATION_FAILED",
      "Push token registration request is invalid.",
      422,
      requestId,
      rateLimit,
    );
  }

  const service = createServiceSupabaseClient();
  const now = new Date().toISOString();
  const upsert = await service
    .from("push_tokens")
    .upsert(
      {
        user_id: session.userId,
        expo_push_token: parsed.expo_push_token,
        platform: parsed.platform,
        app_version: parsed.app_version,
        last_seen_at: now,
        updated_at: now,
      },
      { onConflict: "user_id,expo_push_token" },
    );

  if (upsert.error) {
    return errorResponse("INTERNAL_ERROR", "Could not register the push token.", 500, requestId, rateLimit);
  }

  return jsonResponse({ ok: true }, 200, requestId, rateLimit);
}

async function isActiveUser(
  supabase: ReturnType<typeof createClient<Database>>,
  role: "teacher" | "student",
  authUserId: string,
): Promise<boolean> {
  const table = role === "student" ? "students" : "teachers";
  const profile = await supabase
    .from(table)
    .select("account_status")
    .eq("auth_user_id", authUserId)
    .maybeSingle();
  if (profile.error || !profile.data) {
    return false;
  }
  return profile.data.account_status === "active";
}
