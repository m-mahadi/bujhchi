import Link from "next/link";
import { forbidden, redirect } from "next/navigation";
import type { ReactNode } from "react";

import { SignOutButton } from "../../components/sign-out-button";
import { Button } from "../../components/ui/button";
import { adminCreationEnabled, isFounderAdmin } from "../../lib/auth/founder-admin";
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
    .select("id, full_name, email")
    .eq("auth_user_id", session.userId)
    .eq("status", "active")
    .maybeSingle();

  if (admin.error || !admin.data) {
    forbidden();
  }

  // Founder-only: an active admin still needs to be on the ADMIN_OWNER_EMAILS
  // allowlist (fail-closed in production) to open the admin area.
  if (!isFounderAdmin(admin.data.email)) {
    forbidden();
  }

  const showAdminUsers = adminCreationEnabled();

  return (
    <div className="page-shell">
      <header className="app-topbar">
        <div className="topbar-inner">
          <strong className="serif">Bujhchi admin</strong>
          <nav className="admin-nav">
            <Button asChild variant="ghost" size="sm"><Link href="/admin">Home</Link></Button>
            <Button asChild variant="ghost" size="sm"><Link href="/admin/teachers">Teachers</Link></Button>
            <Button asChild variant="ghost" size="sm"><Link href="/admin/students">Students</Link></Button>
            <Button asChild variant="ghost" size="sm"><Link href="/admin/fulfillments">Fulfillments</Link></Button>
            <Button asChild variant="ghost" size="sm"><Link href="/admin/dead-letters">Dead-letters</Link></Button>
            <Button asChild variant="ghost" size="sm"><Link href="/admin/audit">Audit</Link></Button>
            <Button asChild variant="ghost" size="sm"><Link href="/admin/settings">Settings</Link></Button>
            {showAdminUsers ? <Button asChild variant="ghost" size="sm"><Link href="/admin/users">Admins</Link></Button> : null}
          </nav>
          <SignOutButton />
        </div>
      </header>
      <main className="app-content">{children}</main>
    </div>
  );
}
