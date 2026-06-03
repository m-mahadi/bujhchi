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
 * Resolves the committed default sender. The fake is always used unless a real
 * Expo sender is explicitly enabled via env.
 */
export function resolveDefaultPushSender(): PushSender {
  if (process.env.EXPO_PUSH_ENABLED === "true") {
    return createExpoPushSender();
  }
  return createFakePushSender();
}
