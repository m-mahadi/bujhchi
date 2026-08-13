import { createHash } from "node:crypto";

import { canonicalizeJson } from "@bujhchi/contracts";

import type { Database, Json } from "@bujhchi/db";
import type { SupabaseClient } from "@supabase/supabase-js";

export type IdempotencyBeginResult =
  | { status: "started" }
  | { status: "missing" }
  | { status: "invalid" }
  | { status: "reused" }
  | { status: "in_flight" }
  | { status: "replay"; responseStatus: number; responseBody: Json };

type Client = SupabaseClient<Database>;

const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;

export function hashRequestBody(body: unknown): string {
  return createHash("sha256").update(canonicalizeJson(body)).digest("hex");
}

export function getIdempotencyKey(request: Request): string | null {
  return request.headers.get("Idempotency-Key");
}

export function isValidIdempotencyKey(key: string): boolean {
  return key.length >= 8 && key.length <= 200 && /^[\x21-\x7e]+$/.test(key);
}

export async function beginIdempotentRequest(
  client: Client,
  scope: string,
  key: string | null,
  requestHash: string,
): Promise<IdempotencyBeginResult> {
  if (!key) {
    return { status: "missing" };
  }

  if (!isValidIdempotencyKey(key)) {
    return { status: "invalid" };
  }

  const now = Date.now();
  const expiresAt = new Date(now + IDEMPOTENCY_TTL_MS).toISOString();
  const insert = await client.from("idempotency_keys").insert({
    scope,
    idempotency_key: key,
    request_hash: requestHash,
    status: "in_flight",
    expires_at: expiresAt,
  });

  if (!insert.error) {
    return { status: "started" };
  }

  if (insert.error.code !== "23505") {
    throw insert.error;
  }

  const existing = await client
    .from("idempotency_keys")
    .select("request_hash, response_status, response_body, status, expires_at")
    .eq("scope", scope)
    .eq("idempotency_key", key)
    .single();

  if (existing.error) {
    throw existing.error;
  }

  if (new Date(existing.data.expires_at).getTime() <= now) {
    await client.from("idempotency_keys").delete().eq("scope", scope).eq("idempotency_key", key);
    return beginIdempotentRequest(client, scope, key, requestHash);
  }

  if (existing.data.request_hash !== requestHash) {
    return { status: "reused" };
  }

  if (existing.data.status === "in_flight") {
    return { status: "in_flight" };
  }

  if (existing.data.response_status && existing.data.response_body !== null) {
    return {
      status: "replay",
      responseStatus: existing.data.response_status,
      responseBody: existing.data.response_body,
    };
  }

  return { status: "in_flight" };
}

export async function finishIdempotentRequest(
  client: Client,
  scope: string,
  key: string | null,
  status: "succeeded" | "failed",
  responseStatus: number,
  responseBody: Json,
  resourceType?: string,
  resourceId?: string,
): Promise<void> {
  if (!key) {
    return;
  }

  const { error } = await client
    .from("idempotency_keys")
    .update({
      status,
      response_status: responseStatus,
      response_body: responseBody,
      resource_type: resourceType,
      resource_id: resourceId,
    })
    .eq("scope", scope)
    .eq("idempotency_key", key);

  if (error) {
    throw error;
  }
}
