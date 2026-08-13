// Founder-only admin allowlist (admin demo hardening).
//
// The admin area is meant for the founder alone. We gate both the cookie page
// session (`/admin/layout.tsx`) and every Bearer admin mutation
// (`requireBearerAdminSession`) on the active admin's email being in
// `ADMIN_OWNER_EMAILS` (comma-separated, lowercase).
//
// Production requires an explicit allowlist. Dev/test stays permissive so local
// fixtures work without publishing a real founder address in source.

export function founderAdminEmails(): string[] {
  const raw = process.env.ADMIN_OWNER_EMAILS ?? "";
  return raw
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter((email) => email.length > 0);
}

function emailMatches(email: string | null | undefined, allowlist: string[]): boolean {
  return typeof email === "string" && allowlist.includes(email.trim().toLowerCase());
}

/** True only when this admin email may use the admin area. */
export function isFounderAdmin(email: string | null | undefined): boolean {
  const allowlist = founderAdminEmails();

  if (allowlist.length > 0) {
    return emailMatches(email, allowlist);
  }

  return process.env.NODE_ENV !== "production";
}

/** Whether subsequent admin creation is enabled (off by default). */
export function adminCreationEnabled(): boolean {
  return process.env.ADMIN_ALLOW_ADMIN_CREATION === "true";
}
