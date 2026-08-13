import { redirect } from "next/navigation";

import { createSupabaseServerClient } from "../supabase/server";
import { homePathForRole, resolveAppRole, type AppRole } from "./role";

type RequireSessionOptions = {
  allow?: AppRole[];
};

export async function requireSession(options?: RequireSessionOptions) {
  const supabase = await createSupabaseServerClient();
  const session = await resolveAppRole(supabase);

  if (!session) {
    redirect("/login");
  }

  if (options?.allow && !options.allow.includes(session.role)) {
    redirect(homePathForRole(session.role));
  }

  return { supabase, session };
}
