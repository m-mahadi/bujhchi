import { spawnSync } from "node:child_process";

import { localSupabaseEnv } from "./local-supabase-env.mjs";

const [rawCommand, ...args] = process.argv.slice(2);
if (!rawCommand) {
  console.error("Usage: with-local-supabase <command> [...args]");
  process.exit(2);
}

const command = process.platform === "win32" && rawCommand === "pnpm" ? "pnpm.cmd" : rawCommand;
let env;
try {
  env = localSupabaseEnv();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}

const result = spawnSync(command, args, {
  cwd: process.cwd(),
  env,
  stdio: "inherit",
  shell: process.platform === "win32",
});

if (result.error) console.error(result.error.message);
process.exit(result.status ?? 1);
