/**
 * Push delivery seam for the notification worker.
 *
 * The committed default is a no-op/recording fake (no network). A real Expo
 * adapter lives behind the same port but is env-gated and never exercised in
 * tests, matching the grader/provider seam pattern.
 */

export interface PushMessage {
  expo_push_token: string;
  title: string;
  body?: string;
  data: {
    type: string;
    target_table: string;
    target_id: string;
    secondary_target_id?: string;
  };
}

export interface PushSender {
  send(messages: PushMessage[]): Promise<void>;
}

export interface FakePushSender extends PushSender {
  /** Every message handed to `send`, flattened in call order (for assertions). */
  readonly sent: PushMessage[];
}

/**
 * A recording fake. It performs no network I/O and simply records every message
 * it is asked to send so tests can assert the fanout.
 */
export function createFakePushSender(): FakePushSender {
  const sent: PushMessage[] = [];
  return {
    sent,
    async send(messages: PushMessage[]): Promise<void> {
      sent.push(...messages);
    },
  };
}

const EXPO_PUSH_ENDPOINT = "https://exp.host/--/api/v2/push/send";

/**
 * Real Expo adapter. Env-gated and unexercised in tests (no creds in CI). It is
 * only constructed when `EXPO_PUSH_ENABLED` is truthy; otherwise the worker uses
 * the recording fake.
 */
export function createExpoPushSender(): PushSender {
  const accessToken = process.env.EXPO_ACCESS_TOKEN;
  return {
    async send(messages: PushMessage[]): Promise<void> {
      if (messages.length === 0) {
        return;
      }
      const headers: Record<string, string> = {
        "content-type": "application/json",
        accept: "application/json",
      };
      if (accessToken) {
        headers.authorization = `Bearer ${accessToken}`;
      }
      const payload = messages.map((message) => ({
        to: message.expo_push_token,
        title: message.title,
        ...(message.body ? { body: message.body } : {}),
        data: message.data,
      }));
      const response = await fetch(EXPO_PUSH_ENDPOINT, {
        method: "POST",
        headers,
        body: JSON.stringify(payload),
      });
      if (!response.ok) {
        throw new Error(`EXPO_PUSH_FAILED: ${response.status}`);
      }
    },
  };
}

/**
 * Real FCM HTTP v1 adapter. Used when the app registers raw FCM device tokens
 * (bare Expo workflow — no Expo push service account needed). Env-gated:
 * `FCM_PUSH_ENABLED=true` plus either `FCM_SERVICE_ACCOUNT_JSON` (inline JSON,
 * e.g. on Railway) or Google ADC. `message.expo_push_token` carries the raw FCM
 * token in this mode — the field name is historical.
 */
export function createFcmPushSender(): PushSender {
  let cached: { auth: import("google-auth-library").GoogleAuth; projectId: string } | null = null;

  async function setup() {
    if (cached) return cached;
    const { GoogleAuth } = await import("google-auth-library");
    const inline = process.env.FCM_SERVICE_ACCOUNT_JSON;
    const credentials = inline ? JSON.parse(inline) : undefined;
    const auth = new GoogleAuth({
      ...(credentials ? { credentials } : {}),
      scopes: "https://www.googleapis.com/auth/firebase.messaging",
    });
    const projectId =
      process.env.FCM_PROJECT_ID ?? credentials?.project_id ?? (await auth.getProjectId());
    if (!projectId) {
      throw new Error("FCM_PUSH_FAILED: no FCM project id (set FCM_PROJECT_ID).");
    }
    cached = { auth, projectId };
    return cached;
  }

  return {
    async send(messages: PushMessage[]): Promise<void> {
      if (messages.length === 0) {
        return;
      }
      const { auth, projectId } = await setup();
      const token = await auth.getAccessToken();
      const url = `https://fcm.googleapis.com/v1/projects/${projectId}/messages:send`;
      // FCM v1 is one message per request; sends are per-recipient anyway.
      for (const message of messages) {
        const response = await fetch(url, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            message: {
              token: message.expo_push_token,
              notification: {
                title: message.title,
                ...(message.body ? { body: message.body } : {}),
              },
              // FCM data values must be strings.
              data: Object.fromEntries(
                Object.entries(message.data)
                  .filter(([, v]) => v !== undefined)
                  .map(([k, v]) => [k, String(v)]),
              ),
            },
          }),
        });
        if (!response.ok) {
          // 404/410 = stale token — not worth failing the batch over.
          if (response.status === 404 || response.status === 410) {
            continue;
          }
          throw new Error(`FCM_PUSH_FAILED: ${response.status}`);
        }
      }
    },
  };
}

/**
 * Resolves the committed default sender. The fake is always used unless a real
 * sender is explicitly enabled via env (FCM preferred; Expo legacy).
 */
export function resolveDefaultPushSender(): PushSender {
  if (process.env.FCM_PUSH_ENABLED === "true") {
    return createFcmPushSender();
  }
  if (process.env.EXPO_PUSH_ENABLED === "true") {
    return createExpoPushSender();
  }
  return createFakePushSender();
}
