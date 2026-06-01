import type { ServiceClient } from "./supabase.js";
import { asWorkerRpcClient } from "./rpc.js";
import { ENROLLMENT_EVENTS_QUEUE } from "../enrollment-backfill/types.js";

export interface RawQueueRow {
  msg_id: number;
  read_ct: number;
  enqueued_at: string;
  vt: string;
  message: unknown;
}

export async function readOnce(
  client: ServiceClient,
  queueName: string,
  vt: number,
): Promise<RawQueueRow | null> {
  const { data, error } = await client.rpc("read_queue_once", {
    p_queue_name: queueName,
    p_vt: vt,
  });

  if (error) {
    throw error;
  }

  const row = (data ?? [])[0] as RawQueueRow | undefined;
  return row ?? null;
}

export async function ack(
  client: ServiceClient,
  queueName: string,
  msgId: number,
): Promise<void> {
  const { error } = await asWorkerRpcClient(client).rpc("delete_queue_message", {
    p_queue_name: queueName,
    p_msg_id: msgId,
  });

  if (error) {
    throw error;
  }
}

export async function drainQueue(client: ServiceClient): Promise<void> {
  for (;;) {
    const { data, error } = await client.rpc("pop_queue_once", {
      p_queue_name: ENROLLMENT_EVENTS_QUEUE,
    });

    if (error) {
      throw error;
    }

    if (!data || data.length === 0) {
      return;
    }
  }
}
