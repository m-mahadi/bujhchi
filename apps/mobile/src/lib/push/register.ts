/**
 * Best-effort push-token registration. Runs once per app session after sign-in.
 *
 * Uses the raw FCM device token (bare workflow — no Expo push account), which
 * the server stores via POST /api/v1/push/register and delivers through the
 * worker's FCM sender. Every failure path is silent by design: push is an
 * enhancement, never a login blocker (e.g. devices without Google services,
 * permission denied, or a build without google-services.json).
 */
import Constants from "expo-constants";

import { apiPost } from "../api/client";

let attempted = false;

export async function registerPushTokenOnce(): Promise<void> {
  if (attempted) return;
  attempted = true;

  try {
    const Notifications = await import("expo-notifications");

    const permission = await Notifications.getPermissionsAsync();
    let granted = permission.granted;
    if (!granted && permission.canAskAgain) {
      granted = (await Notifications.requestPermissionsAsync()).granted;
    }
    if (!granted) return;

    const device = await Notifications.getDevicePushTokenAsync();
    const token = typeof device.data === "string" ? device.data : null;
    if (!token) return;

    await apiPost("/api/v1/push/register", {
      body: {
        expo_push_token: token,
        platform: "android",
        app_version: Constants.expoConfig?.version ?? "0.0.0",
      },
    });
  } catch {
    // ponytail: silent by contract — push registration must never surface errors
  }
}

/** Test/logout hook: allow a fresh attempt for the next session. */
export function resetPushRegistration(): void {
  attempted = false;
}
