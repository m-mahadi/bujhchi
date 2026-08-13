import type {
  StudentSignupResponse,
  TeacherSignupResponse,
} from "@bujhchi/contracts";
import { parseSignupRequest } from "@bujhchi/contracts";

import type { Database, Json } from "@bujhchi/db";
import type { SupabaseClient, User } from "@supabase/supabase-js";

import { errorResponse, getClientIp, jsonResponse, readJson, requestContext } from "../api/http";
import {
  beginIdempotentRequest,
  finishIdempotentRequest,
  getIdempotencyKey,
  hashRequestBody,
} from "../api/idempotency";
import { checkRateLimit, type RateLimitResult } from "../api/rate-limit";
import { createAnonSupabaseClient, createServiceSupabaseClient } from "../api/supabase";
import { isDisposableEmailDomain } from "./disposable-emails";

type Client = SupabaseClient<Database>;
type SignupRole = "teacher" | "student";
type SignupResponse = TeacherSignupResponse | StudentSignupResponse;

const SIGNUP_LIMIT = 5;
const SIGNUP_WINDOW_MS = 60_000;

export async function handleSignup(request: Request, role: SignupRole): Promise<Response> {
  const context = requestContext(request);
  const rateLimit = checkRateLimit("auth:signup", getClientIp(request), SIGNUP_LIMIT, SIGNUP_WINDOW_MS);

  try {
    return await handleSignupRequest(request, role, context.requestId, rateLimit);
  } catch {
    return errorResponse(
      "INTERNAL_ERROR",
      "An unexpected error occurred.",
      500,
      context.requestId,
      rateLimit,
    );
  }
}

async function handleSignupRequest(
  request: Request,
  role: SignupRole,
  requestId: string,
  rateLimit: RateLimitResult,
): Promise<Response> {
  const service = createServiceSupabaseClient();
  const anon = createAnonSupabaseClient();
  const scope = `POST:/api/v1/auth/${role}/signup`;

  if (!rateLimit.allowed) {
    return errorResponse(
      "RATE_LIMIT_EXCEEDED",
      "Too many signup attempts. Please try again shortly.",
      429,
      requestId,
      rateLimit,
      undefined,
      { "Retry-After": String(rateLimit.retryAfterSeconds ?? 1) },
    );
  }

  if ((process.env.AUTH_SIGNUP_ENABLED ?? "true").toLowerCase() === "false") {
    return errorResponse(
      "SIGNUP_DISABLED",
      "Signup is temporarily unavailable.",
      503,
      requestId,
      rateLimit,
    );
  }

  const rawBody = await readJson(request);
  const parsed = parseSignupRequest(rawBody);
  if (!parsed.success) {
    return errorResponse(
      "VALIDATION_FAILED",
      "Signup request is invalid.",
      400,
      requestId,
      rateLimit,
      parsed.details,
    );
  }

  // Block obvious junk (disposable/throwaway email services + reserved test
  // TLDs) before doing any account work. This is not real verification — a
  // confirmation email is — but it stops the easiest fake-account abuse.
  if (isDisposableEmailDomain(parsed.data.email)) {
    return errorResponse(
      "VALIDATION_FAILED",
      "Please sign up with a permanent personal email address.",
      400,
      requestId,
      rateLimit,
    );
  }

  const requestHash = hashRequestBody(parsed.data);
  const idempotencyKey = getIdempotencyKey(request);
  const idempotency = await beginIdempotentRequest(service, scope, idempotencyKey, requestHash);

  if (idempotency.status === "missing" || idempotency.status === "invalid") {
    return errorResponse(
      "IDEMPOTENCY_KEY_REQUIRED",
      "Signup requires a valid Idempotency-Key header.",
      400,
      requestId,
      rateLimit,
    );
  }

  if (idempotency.status === "reused") {
    return errorResponse(
      "IDEMPOTENCY_KEY_REUSED",
      "This idempotency key was used with a different signup request.",
      422,
      requestId,
      rateLimit,
    );
  }

  if (idempotency.status === "in_flight") {
    return errorResponse(
      "IDEMPOTENCY_IN_PROGRESS",
      "A signup request with this idempotency key is already in progress.",
      409,
      requestId,
      rateLimit,
      undefined,
      { "Retry-After": "1" },
    );
  }

  if (idempotency.status === "replay") {
    return jsonResponse(idempotency.responseBody, idempotency.responseStatus, requestId, rateLimit);
  }

  const duplicate = await emailAlreadyRegistered(service, parsed.data.email);
  if (duplicate) {
    const body = {
      error: {
        code: "EMAIL_ALREADY_REGISTERED",
        message: "An account with this email already exists.",
        request_id: requestId,
      },
    };
    await finishIdempotentRequest(service, scope, idempotencyKey, "failed", 409, body);
    return jsonResponse(body, 409, requestId, rateLimit);
  }

  const redirectTo = `${process.env.AUTH_REDIRECT_BASE_URL ?? "http://localhost:3000"}/auth/callback`;
  const signup = await anon.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      emailRedirectTo: redirectTo,
      data: {
        bujhchi_signup_request_id: requestId,
        bujhchi_signup_role: role,
        bujhchi_signup_status: "pending",
      },
    },
  });

  if (signup.error) {
    const duplicateFromAuth = /already|registered|exists/i.test(signup.error.message);
    const status = duplicateFromAuth ? 409 : 503;
    const code = duplicateFromAuth ? "EMAIL_ALREADY_REGISTERED" : "AUTH_PROVIDER_UNAVAILABLE";
    const body = {
      error: {
        code,
        message: duplicateFromAuth
          ? "An account with this email already exists."
          : "Signup is temporarily unavailable.",
        request_id: requestId,
      },
    };
    await finishIdempotentRequest(service, scope, idempotencyKey, "failed", status, body);
    return jsonResponse(body, status, requestId, rateLimit);
  }

  const authUser = signup.data.user;
  const hasNoIdentity = Array.isArray(authUser?.identities) && authUser.identities.length === 0;
  if (!authUser?.id || authUser.email?.toLowerCase() !== parsed.data.email || hasNoIdentity) {
    const body = {
      error: {
        code: "EMAIL_ALREADY_REGISTERED",
        message: "An account with this email already exists.",
        request_id: requestId,
      },
    };
    await finishIdempotentRequest(service, scope, idempotencyKey, "failed", 409, body);
    return jsonResponse(body, 409, requestId, rateLimit);
  }

  const testFault = testFaultMode(request);
  if (testFault === "profile-create-compensation-pending") {
    await writeCompensationAudit(service, authUser, role, requestId);
    const body = {
      error: {
        code: "COMPENSATION_PENDING",
        message: "Signup cleanup is pending manual repair.",
        request_id: requestId,
      },
    };
    await finishIdempotentRequest(service, scope, idempotencyKey, "failed", 500, body);
    return jsonResponse(body, 500, requestId, rateLimit);
  }

  if (testFault === "profile-create") {
    return handleProfileFailure({
      service,
      scope,
      idempotencyKey,
      authUser,
      role,
      requestId,
      rateLimit,
    });
  }

  const rpc = await service.rpc("create_signup_identity", {
    p_auth_user_id: authUser.id,
    p_role: role,
    p_full_name: parsed.data.full_name,
    p_email: parsed.data.email,
  });

  if (rpc.error || !rpc.data?.[0]) {
    return handleProfileFailure({
      service,
      scope,
      idempotencyKey,
      authUser,
      role,
      requestId,
      rateLimit,
    });
  }

  const profile = rpc.data[0];
  const body: SignupResponse =
    role === "teacher"
      ? { teacher_id: profile.profile_id, email: profile.email }
      : { student_id: profile.profile_id, email: profile.email };
  await finishIdempotentRequest(
    service,
    scope,
    idempotencyKey,
    "succeeded",
    201,
    body as unknown as Json,
    role === "teacher" ? "teachers" : "students",
    profile.profile_id,
  );

  return jsonResponse(body, 201, requestId, rateLimit);
}

async function handleProfileFailure({
  service,
  scope,
  idempotencyKey,
  authUser,
  role,
  requestId,
  rateLimit,
}: {
  service: Client;
  scope: string;
  idempotencyKey: string | null;
  authUser: User;
  role: SignupRole;
  requestId: string;
  rateLimit: RateLimitResult;
}): Promise<Response> {
  const compensated = await compensateSignupUser(service, authUser.id);
  const code = compensated ? "PROFILE_CREATE_FAILED" : "COMPENSATION_PENDING";
  if (!compensated) {
    await writeCompensationAudit(service, authUser, role, requestId);
  }

  const body = {
    error: {
      code,
      message: compensated
        ? "Signup could not create the profile. Please retry."
        : "Signup cleanup is pending manual repair.",
      request_id: requestId,
    },
  };
  await finishIdempotentRequest(service, scope, idempotencyKey, "failed", 500, body);
  return jsonResponse(body, 500, requestId, rateLimit);
}

async function compensateSignupUser(client: Client, authUserId: string): Promise<boolean> {
  const failures: unknown[] = [];
  const profileTables = ["teachers", "students"] as const;

  for (const table of profileTables) {
    const { error } = await client.from(table).delete().eq("auth_user_id", authUserId);
    if (error) failures.push(error);
  }

  const roleDelete = await client.from("auth_user_roles").delete().eq("auth_user_id", authUserId);
  if (roleDelete.error) failures.push(roleDelete.error);

  const authDelete = await client.auth.admin.deleteUser(authUserId);
  if (authDelete.error) failures.push(authDelete.error);

  return failures.length === 0;
}

async function emailAlreadyRegistered(client: Client, email: string): Promise<boolean> {
  const [teachers, students, admins] = await Promise.all([
    client.from("teachers").select("id").eq("email", email).limit(1),
    client.from("students").select("id").eq("email", email).limit(1),
    client.from("admin_users").select("id").eq("email", email).limit(1),
  ]);
  if (teachers.error) throw teachers.error;
  if (students.error) throw students.error;
  if (admins.error) throw admins.error;

  if ((teachers.data?.length ?? 0) > 0 || (students.data?.length ?? 0) > 0 || (admins.data?.length ?? 0) > 0) {
    return true;
  }

  const authUsers = await listAuthUsersByEmail(client, email);
  for (const user of authUsers) {
    if (await isStaleIncompleteSignup(client, user)) {
      await compensateSignupUser(client, user.id);
    } else {
      return true;
    }
  }

  return false;
}

async function listAuthUsersByEmail(client: Client, email: string): Promise<User[]> {
  const users: User[] = [];
  let page = 1;

  while (true) {
    const result = await client.auth.admin.listUsers({ page, perPage: 1000 });
    if (result.error) throw result.error;
    users.push(...result.data.users.filter((user) => user.email?.toLowerCase() === email));
    if (!result.data.nextPage) break;
    page = result.data.nextPage;
  }

  return users;
}

async function isStaleIncompleteSignup(client: Client, user: User): Promise<boolean> {
  const metadata = (user.user_metadata ?? {}) as Record<string, unknown>;
  const createdAt = new Date(user.created_at).getTime();
  const stale = metadata.bujhchi_signup_status === "pending" && Date.now() - createdAt > 15 * 60_000;
  if (!stale) return false;

  const [teachers, students, roles] = await Promise.all([
    client.from("teachers").select("id").eq("auth_user_id", user.id).limit(1),
    client.from("students").select("id").eq("auth_user_id", user.id).limit(1),
    client.from("auth_user_roles").select("auth_user_id").eq("auth_user_id", user.id).limit(1),
  ]);
  if (teachers.error) throw teachers.error;
  if (students.error) throw students.error;
  if (roles.error) throw roles.error;

  return (
    (teachers.data?.length ?? 0) === 0 &&
    (students.data?.length ?? 0) === 0 &&
    (roles.data?.length ?? 0) === 0
  );
}

async function writeCompensationAudit(
  client: Client,
  authUser: User,
  role: SignupRole,
  requestId: string,
): Promise<void> {
  await client.from("admin_audit_logs").insert({
    admin_user_id: null,
    action_type: "auth_signup_compensation_failed",
    target_entity_type: "auth.users",
    target_entity_id: authUser.id,
    notes: "Block 13 signup compensation failed or was forced pending.",
    metadata: {
      request_id: requestId,
      signup_role: role,
      email: authUser.email?.toLowerCase() ?? null,
    },
  });
}

function testFaultMode(request: Request): string | null {
  const fault = request.headers.get("X-Bujhchi-Test-Fault");
  const env = process.env.BUJHCHI_ENV;

  if (
    process.env.AUTH_SIGNUP_TEST_FAULTS_ENABLED !== "true" ||
    (env !== "local" && env !== "test")
  ) {
    return null;
  }

  return fault === "profile-create" || fault === "profile-create-compensation-pending"
    ? fault
    : null;
}
