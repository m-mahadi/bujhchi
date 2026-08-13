import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, describe, expect, it, vi } from "vitest";

import {
  APP_BUILD,
  APP_VERSION,
  checkForRequiredUpdate,
  isUpdateRequired,
} from "../src/lib/version/check";

const appJson = JSON.parse(
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "app.json"), "utf8"),
) as { expo: { version: string; android: { versionCode: number } } };

describe("version gate", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("requires update only when the build is below the server floor", () => {
    expect(isUpdateRequired(1, 2)).toBe(true);
    expect(isUpdateRequired(2, 2)).toBe(false);
    expect(isUpdateRequired(3, 2)).toBe(false);
  });

  it("APP_BUILD stays in lockstep with app.json android.versionCode", () => {
    // bump-version.mjs updates both; this fails loudly if they ever drift.
    expect(APP_BUILD).toBe(appJson.expo.android.versionCode);
  });

  it("APP_VERSION stays in lockstep with app.json version", () => {
    expect(APP_VERSION).toBe(appJson.expo.version);
  });

  it("flags update when the API floor is above this build", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({
          min_supported_build: APP_BUILD + 1,
          latest_version: "0.2.0",
        }),
      })),
    );
    const result = await checkForRequiredUpdate("https://api.example.com");
    expect(result).toEqual({ updateRequired: true, latestVersion: "0.2.0" });
  });

  it("never locks the user out on a network error", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("offline");
      }),
    );
    const result = await checkForRequiredUpdate("https://api.example.com");
    expect(result).toEqual({ updateRequired: false, latestVersion: null });
  });

  it("treats a non-ok response as no forced update", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: false, json: async () => ({}) })),
    );
    const result = await checkForRequiredUpdate("https://api.example.com");
    expect(result).toEqual({ updateRequired: false, latestVersion: null });
  });
});
