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
