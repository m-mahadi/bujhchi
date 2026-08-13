"use server";

import { redirect } from "next/navigation";

import { appPathAllowedForRole, safeAppPath } from "../../lib/auth/redirect";
import { homePathForRole, loginErrorMessage, resolveAppRole } from "../../lib/auth/role";
import { createSupabaseServerClient } from "../../lib/supabase/server";

export type LoginState = {
  error?: string;
};

export async function loginAction(
  _prevState: LoginState,
  formData: FormData,
): Promise<LoginState> {
  const email = String(formData.get("email") ?? "")
    .trim()
    .toLowerCase();
  const password = String(formData.get("password") ?? "");

  if (!email || !password) {
    return { error: "Email and password are required." };
  }

  const supabase = await createSupabaseServerClient();

  try {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      return { error: loginErrorMessage(error.code) };
    }
  } catch {
    return { error: "We could not reach sign-in. Check your connection and try again." };
  }

  const session = await resolveAppRole(supabase);
  if (!session) {
    await supabase.auth.signOut();
    return { error: "This account is not active or has no assigned role." };
  }

  const nextPath = safeAppPath(String(formData.get("next") ?? ""));
  if (nextPath && appPathAllowedForRole(nextPath, session.role)) {
    redirect(nextPath);
  }

  redirect(homePathForRole(session.role));
}
