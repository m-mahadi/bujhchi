import { type NextRequest } from "next/server";

import { updateSession } from "./lib/supabase/middleware";

export async function middleware(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  matcher: [
    "/",
    "/login",
    "/forgot-password",
    "/signup/:path*",
    "/teacher/:path*",
    "/student/:path*",
    "/admin/:path*",
    "/auth/logout",
  ],
};
