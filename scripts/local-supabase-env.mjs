import { spawnSync } from "node:child_process";

const pnpm = process.platform === "win32" ? "pnpm.cmd" : "pnpm";

export function localSupabaseEnv(base = process.env) {
  const env = { ...base };
  if (env.SUPABASE_SERVICE_ROLE_KEY && env.SUPABASE_ANON_KEY) return env;

  const status = spawnSync(pnpm, ["exec", "supabase", "status", "-o", "json"], {
    cwd: process.cwd(),
    encoding: "utf8",
    shell: process.platform === "win32",
  });

  if (status.error || status.status !== 0) {
    if (status.stderr) process.stderr.write(status.stderr);
    if (status.error) console.error(status.error.message);
    throw new Error("Local Supabase is required when test credentials are not set.");
  }

  const local = JSON.parse(status.stdout);
  env.SUPABASE_URL ??= local.API_URL;
  env.NEXT_PUBLIC_SUPABASE_URL ??= local.API_URL;
  env.SUPABASE_ANON_KEY ??= local.ANON_KEY;
  env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= local.ANON_KEY;
  env.SUPABASE_SERVICE_ROLE_KEY ??= local.SERVICE_ROLE_KEY;
  return env;
}
