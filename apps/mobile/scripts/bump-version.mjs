// Bump Android versionCode in app.json so each release registers as an update.
// Run before every release build: `node scripts/bump-version.mjs`.
// (expo prebuild maps expo.android.versionCode -> build.gradle versionCode.)
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const mobileRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const appJsonPath = join(mobileRoot, "app.json");
const checkPath = join(mobileRoot, "src", "lib", "version", "check.ts");

const config = JSON.parse(readFileSync(appJsonPath, "utf8"));
config.expo = config.expo ?? {};
config.expo.android = config.expo.android ?? {};

const current = Number.isInteger(config.expo.android.versionCode)
  ? config.expo.android.versionCode
  : 0;
const next = current + 1;
config.expo.android.versionCode = next;
writeFileSync(appJsonPath, `${JSON.stringify(config, null, 2)}\n`, "utf8");

// Keep APP_BUILD in lockstep so the version gate reports the true build number.
// (A drift test in tests/version-check.test.ts also guards this.)
const check = readFileSync(checkPath, "utf8");
const updated = check.replace(/export const APP_BUILD = \d+;/, `export const APP_BUILD = ${next};`);
if (updated === check) {
  throw new Error("bump-version: could not find `export const APP_BUILD = <n>;` in check.ts");
}
writeFileSync(checkPath, updated, "utf8");

console.log(`android.versionCode + APP_BUILD: ${current || "(unset)"} -> ${next}`);
