import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import type { Database } from "@bujhchi/db";

import { homePathForRole, type AppRole } from "../auth/role";
import { getSupabaseAnonKey, getSupabaseUrl, requireSupabaseAnonKey } from "./env";

function isAppRole(role: string | undefined): role is AppRole {
  return role === "teacher" || role === "student" || role === "admin";
}

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });
  const url = getSupabaseUrl();
  const anonKey = requireSupabaseAnonKey("web auth middleware");

  const supabase = createServerClient<Database>(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }

        supabaseResponse = NextResponse.next({ request });

        for (const { name, value, options } of cookiesToSet) {
          supabaseResponse.cookies.set(name, value, options);
        }
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const pathname = request.nextUrl.pathname;
  const isAuthPage =
    pathname === "/login" ||
    pathname === "/forgot-password" ||
    pathname.startsWith("/signup");
  const isProtected =
    pathname.startsWith("/teacher") ||
    pathname.startsWith("/student") ||
    pathname.startsWith("/admin");

  if (!user && isProtected) {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = "/login";
    redirectUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(redirectUrl);
  }

  if (user && isAuthPage) {
    const { data: roleRow } = await supabase
      .from("auth_user_roles")
      .select("role")
      .eq("auth_user_id", user.id)
      .maybeSingle();

    if (isAppRole(roleRow?.role)) {
      const redirectUrl = request.nextUrl.clone();
      redirectUrl.pathname = homePathForRole(roleRow.role);
      redirectUrl.search = "";
      return NextResponse.redirect(redirectUrl);
    }

    await supabase.auth.signOut();
  }

  return supabaseResponse;
}

/** Exported for tests — middleware uses env helpers directly. */
export function middlewareSupabaseConfig() {
  return {
    url: getSupabaseUrl(),
    anonKey: getSupabaseAnonKey(),
  };
}
