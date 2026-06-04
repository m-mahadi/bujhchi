import Link from "next/link";
import { forbidden, redirect } from "next/navigation";
import type { ReactNode } from "react";

import { SignOutButton } from "../../components/sign-out-button";
import { resolveAppRole } from "../../lib/auth/role";
import { createSupabaseServerClient } from "../../lib/supabase/server";

// Block 39 — admin dashboard gate. Pages render under the cookie session; a
// signed-out user is sent to /login, and any non-admin (or revoked admin) hits
// forbidden() → HTTP 403 (app/forbidden.tsx + experimental.authInterrupts).
export default async function AdminLayout({ children }: { children: ReactNode }) {
  const supabase = await createSupabaseServerClient();
  const session = await resolveAppRole(supabase);

  if (!session) {
    redirect("/login");
  }
  if (session.role !== "admin") {
    forbidden();
  }

  const admin = await supabase
    .from("admin_users")
    .select("id, full_name")
    .eq("auth_user_id", session.userId)
    .eq("status", "active")
    .maybeSingle();

  if (admin.error || !admin.data) {
    forbidden();
  }

  return (
    <div className="page-shell">
      <header className="app-topbar">
        <div className="topbar-inner">
          <strong className="serif">Bujhchi admin</strong>
          <nav className="admin-nav">
            <Link href="/admin">Home</Link>
            <Link href="/admin/teachers">Teachers</Link>
            <Link href="/admin/students">Students</Link>
            <Link href="/admin/fulfillments">Fulfillments</Link>
            <Link href="/admin/dead-letters">Dead-letters</Link>
            <Link href="/admin/audit">Audit</Link>
            <Link href="/admin/users">Admins</Link>
          </nav>
          <SignOutButton />
        </div>
      </header>
      <main className="app-content">{children}</main>
    </div>
  );
}
