import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@bujhchi/db";

export type AppRole = "teacher" | "student" | "admin";

type Client = SupabaseClient<Database>;

export async function resolveAppRole(
  supabase: Client,
): Promise<{ userId: string; role: AppRole } | null> {
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return null;
  }

  const { data, error } = await supabase
    .from("auth_user_roles")
    .select("role")
    .eq("auth_user_id", user.id)
    .maybeSingle();

  if (error || !data?.role) {
    return null;
  }

  if (data.role !== "teacher" && data.role !== "student" && data.role !== "admin") {
    return null;
  }

  return { userId: user.id, role: data.role };
}

export function homePathForRole(role: AppRole): string {
  switch (role) {
    case "teacher":
      return "/teacher/home";
    case "admin":
      return "/admin";
    case "student":
      return "/student/home";
  }
}

export function loginErrorMessage(code: string | undefined): string {
  if (code === "invalid_credentials" || code === "invalid_grant") {
    return "Email or password is incorrect.";
  }

  if (code === "email_not_confirmed") {
    return "Confirm your email before signing in. Check your inbox for the verification link.";
  }

  if (code === "over_request_rate_limit" || code === "too_many_requests") {
    return "Too many sign-in attempts. Please wait a minute and try again.";
  }

  return "Sign-in failed. Please try again.";
}
