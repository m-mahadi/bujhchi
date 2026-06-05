import { pathToFileURL } from "node:url";

import type { Json } from "@bujhchi/db";

import { ack, readOnce } from "../lib/queue.js";
import { asWorkerRpcClient } from "../lib/rpc.js";
import { createServiceClient } from "../lib/supabase.js";
import { createFakeExtractFn, createRealExtractFn } from "./adapters.js";
import { handleSelfPracticeSetupJob } from "./handler.js";
import {
  MAX_MESSAGES_PER_RUN,
  MAX_READ_CT,
  SELF_PRACTICE_SETUP_QUEUE,
  VT,
  type ExtractFn,
  type SelfPracticeSetupDeps,
  type SelfPracticeSetupRunOnceSummary,
} from "./types.js";

function defaultExtract(supabase: SelfPracticeSetupDeps["supabase"]): ExtractFn {
  const key = process.env.MISTRAL_API_KEY;
  if (key) {
    return createRealExtractFn(supabase, { mistralApiKey: key });
  }
  // No provider key (local / CI): run hermetically with deterministic output.
  console.warn(
    JSON.stringify({ level: "warn", at: "self_practice_setup_worker", note: "MISTRAL_API_KEY absent; using fake extractor" }),
  );
  return createFakeExtractFn();
}

async function markFailed(
  deps: SelfPracticeSetupDeps,
  sessionId: string,
  code: string,
): Promise<void> {
  const { error } = await asWorkerRpcClient(deps.supabase).rpc("fail_self_practice_setup", {
    p_session_id: sessionId,
    p_error: { code } as unknown as Json,
  });
  if (error) {
    // Non-fatal: the message is acked regardless; the session stays pending and
    // a later manual/admin path can resolve it.
    console.error(
      JSON.stringify({ level: "error", at: "fail_self_practice_setup", code: error.code ?? null }),
    );
  }
}

export async function runSelfPracticeSetupWorkerOnce(
  overrides: Partial<SelfPracticeSetupDeps> = {},
): Promise<SelfPracticeSetupRunOnceSummary> {
  const supabase = overrides.supabase ?? createServiceClient();
  const deps: SelfPracticeSetupDeps = {
    supabase,
    extract: overrides.extract ?? defaultExtract(supabase),
  };

  const summary: SelfPracticeSetupRunOnceSummary = {
    messages_read: 0,
    messages_acked: 0,
    messages_left: 0,
    setups_completed: 0,
    setups_failed: 0,
  };

  for (let i = 0; i < MAX_MESSAGES_PER_RUN; i += 1) {
    const row = await readOnce(deps.supabase, SELF_PRACTICE_SETUP_QUEUE, VT);
    if (!row) {
      break;
    }
    summary.messages_read += 1;

    const result = await handleSelfPracticeSetupJob(deps, row.message);

    if (result.kind === "success") {
      await ack(deps.supabase, SELF_PRACTICE_SETUP_QUEUE, row.msg_id);
      summary.messages_acked += 1;
      summary.setups_completed += 1;
      continue;
    }

    if (result.kind === "skip") {
      await ack(deps.supabase, SELF_PRACTICE_SETUP_QUEUE, row.msg_id);
      summary.messages_acked += 1;
      continue;
    }

    // result.kind === "fail"
    const exhausted = row.read_ct >= MAX_READ_CT;
    if (!result.retryable || exhausted) {
      await markFailed(deps, result.session_id, result.code);
      await ack(deps.supabase, SELF_PRACTICE_SETUP_QUEUE, row.msg_id);
      summary.messages_acked += 1;
      summary.setups_failed += 1;
      continue;
    }

    // Retryable and below the read threshold: leave visible for redelivery.
    summary.messages_left += 1;
  }

  return summary;
}

async function main(): Promise<void> {
  const summary = await runSelfPracticeSetupWorkerOnce();
  console.log(JSON.stringify(summary));
  process.exit(summary.messages_left > 0 ? 1 : 0);
}

const isMain =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMain) {
  main().catch((error) => {
    console.error(
      JSON.stringify({
        level: "fatal",
        at: "self-practice-setup-worker",
        error: error instanceof Error ? error.name : "UnknownError",
      }),
    );
    process.exit(1);
  });
}
