// Client side of the minimum-version gate. Keep APP_BUILD in lockstep with
// app.json's expo.android.versionCode (bumped by scripts/bump-version.mjs).
export const APP_VERSION = "0.2.7";
export const APP_BUILD = 10;

/** Pure, unit-testable: is this build older than the server's floor? */
export function isUpdateRequired(
  currentBuild: number,
  minSupportedBuild: number,
): boolean {
  return currentBuild < minSupportedBuild;
}

/**
 * Ask the backend whether this app build is still supported. Never throws —
 * a network/parse failure resolves to "not required" so a flaky connection
 * can never lock a user out of the app.
 */
export async function checkForRequiredUpdate(
  apiBaseUrl: string,
  timeoutMs = 5000,
): Promise<{ updateRequired: boolean; latestVersion: string | null }> {
  // Hard timeout so a hung connection can never block the launch screen — it
  // aborts and fails open exactly like any other network error.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const base = apiBaseUrl.replace(/\/+$/, "");
    const res = await fetch(`${base}/api/v1/app/version`, {
      method: "GET",
      headers: { accept: "application/json" },
      signal: controller.signal,
    });
    if (!res.ok) {
      return { updateRequired: false, latestVersion: null };
    }
    const data = (await res.json()) as {
      min_supported_build?: number;
      latest_version?: string;
    };
    const min =
      typeof data.min_supported_build === "number" ? data.min_supported_build : 1;
    return {
      updateRequired: isUpdateRequired(APP_BUILD, min),
      latestVersion:
        typeof data.latest_version === "string" ? data.latest_version : null,
    };
  } catch {
    return { updateRequired: false, latestVersion: null };
  } finally {
    clearTimeout(timer);
  }
}
