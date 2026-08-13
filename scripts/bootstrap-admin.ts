import * as path from "node:path";

import * as dotenv from "dotenv";

// Block 39 — first-admin bootstrap.
//
// There is no admin-signup API. The founder runs this once on a fresh DB to
// create the very first admin (auth user + admin role + admin_users profile +
// audit). It requires SUPABASE_SERVICE_ROLE_KEY (only the founder has it).
// Subsequent admins are created from the dashboard (POST /api/v1/admin/users).
//
// Usage (PowerShell):
//   $env:SUPABASE_SERVICE_ROLE_KEY = (pnpm exec supabase status -o json | ConvertFrom-Json).SERVICE_ROLE_KEY
//   pnpm bootstrap:admin -- --email you@example.com --password "strong-pass" --name "Founder"
//
// It only uses fetch (Node 20+), so it has no SDK dependency to hoist.

dotenv.config({ quiet: true });
dotenv.config({ path: path.resolve(process.cwd(), ".env.local"), override: true, quiet: true });

function readArg(flag: string, envName: string): string | undefined {
  const argv = process.argv;
  const index = argv.indexOf(flag);
  if (index >= 0 && index + 1 < argv.length) return argv[index + 1];
  return process.env[envName];
}

function requireEnv(...names: string[]): string {
  for (const name of names) {
    const value = process.env[name];
    if (value) return value;
  }
  throw new Error(`Missing required env: ${names.join(" or ")}`);
}

async function main(): Promise<void> {
  const supabaseUrl = requireEnv("SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_URL");
  const serviceKey = requireEnv("SUPABASE_SERVICE_ROLE_KEY");

  const email = readArg("--email", "ADMIN_EMAIL")?.trim().toLowerCase();
  const password = readArg("--password", "ADMIN_PASSWORD");
  const fullName = readArg("--name", "ADMIN_NAME")?.trim();

  if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    throw new Error("A valid --email (or ADMIN_EMAIL) is required.");
  }
  if (!password || password.length < 8) {
    throw new Error("A --password (or ADMIN_PASSWORD) of at least 8 characters is required.");
  }
  if (!fullName) {
    throw new Error("A --name (or ADMIN_NAME) is required.");
  }

  const authHeaders = {
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
    "content-type": "application/json",
  };

  // 1. Create the auth user.
  const createRes = await fetch(`${supabaseUrl}/auth/v1/admin/users`, {
    method: "POST",
    headers: authHeaders,
    body: JSON.stringify({ email, password, email_confirm: true }),
  });
  const createBody = (await createRes.json().catch(() => ({}))) as { id?: string; msg?: string; message?: string };
  if (!createRes.ok || !createBody.id) {
    throw new Error(`Failed to create auth user: ${createBody.msg ?? createBody.message ?? createRes.status}`);
  }
  const authUserId = createBody.id;

  // 2. Bind the role + profile + audit atomically (actor is null for bootstrap).
  const rpcRes = await fetch(`${supabaseUrl}/rest/v1/rpc/admin_create_admin_user`, {
    method: "POST",
    headers: authHeaders,
    body: JSON.stringify({
      p_actor_admin_user_id: null,
      p_new_auth_user_id: authUserId,
      p_full_name: fullName,
      p_email: email,
    }),
  });

  if (!rpcRes.ok) {
    const rpcErr = await rpcRes.text();
    // Roll back the orphaned auth user so a retry is clean.
    await fetch(`${supabaseUrl}/auth/v1/admin/users/${authUserId}`, {
      method: "DELETE",
      headers: authHeaders,
    }).catch(() => undefined);
    throw new Error(`admin_create_admin_user failed: ${rpcErr}`);
  }

  const rows = (await rpcRes.json().catch(() => [])) as { admin_user_id?: string }[];
  const adminUserId = rows[0]?.admin_user_id;

  console.log(
    JSON.stringify({ ok: true, admin_user_id: adminUserId ?? null, auth_user_id: authUserId, email }),
  );
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
