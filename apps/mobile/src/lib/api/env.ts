// Base URL for the Bujhchi web API (`apps/web` /api/v1 routes).
//
// On the Android emulator the host machine's localhost is reachable at
// 10.0.2.2, so that is the dev default. Override with EXPO_PUBLIC_API_URL for
// physical devices, iOS simulators, or staging/production.
export function getApiBaseUrl(): string {
  return (process.env.EXPO_PUBLIC_API_URL ?? "http://10.0.2.2:3000").replace(/\/+$/, "");
}
