import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, "../../..");
const require = createRequire(import.meta.url);
const directPackageJsonPath = path.resolve(
  repoRoot,
  "node_modules",
  "supabase",
  "package.json",
);
const supabasePackageJsonPath = existsSync(directPackageJsonPath)
  ? directPackageJsonPath
  : require.resolve("supabase/package.json", {
      paths: [repoRoot, scriptDir],
    });
const supabasePackageJson = JSON.parse(
  readFileSync(supabasePackageJsonPath, "utf8"),
);
const supabaseCli = path.resolve(
  path.dirname(supabasePackageJsonPath),
  supabasePackageJson.bin.supabase,
);
const command = process.argv[2];

const commandArgs = {
  start: ["start"],
  stop: ["stop"],
  status: ["status"],
  migrate: ["migration", "up", "--local"],
}[command];

if (!commandArgs) {
  console.error(
    `Unsupported packages/db supabase command: ${command ?? "<missing>"}.`,
  );
  process.exit(1);
}

const result = spawnSync(
  process.execPath,
  [supabaseCli, "--workdir", repoRoot, ...commandArgs],
  {
    cwd: repoRoot,
    stdio: "inherit",
  },
);

if (result.error) {
  console.error(result.error.message);
  process.exit(1);
}

process.exit(result.status ?? 1);
