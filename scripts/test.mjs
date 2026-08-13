import { spawnSync } from "node:child_process";

import { localSupabaseEnv } from "./local-supabase-env.mjs";

const pnpm = process.platform === "win32" ? "pnpm.cmd" : "pnpm";
let env;
try {
  env = localSupabaseEnv();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}

const tests = spawnSync(pnpm, ["-r", "--if-present", "test"], {
  cwd: process.cwd(),
  env,
  stdio: "inherit",
  shell: process.platform === "win32",
});

if (tests.error) {
  console.error(tests.error.message);
  process.exit(1);
}

process.exit(tests.status ?? 1);
