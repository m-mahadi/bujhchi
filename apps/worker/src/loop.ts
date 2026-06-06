// Long-running worker entrypoint for a persistent host (e.g. Railway).
//
// This is how the worker is *meant* to run: a single always-on process that
// drives every queue on a fixed interval. It is platform-wide infrastructure —
// it serves all teachers and students, so onboarding a teacher needs no
// per-teacher worker setup.
//
// Each run-once function reads SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY from the
// process env (injected by the host — no .env file needed) and processes a
// bounded chunk of its queue, so a slow batch self-paces across cycles instead
// of blocking. Errors in one stage never stop the others or the loop.

import { runAssignmentExtractionWorkerOnce } from "./assignment-extraction-worker/run-once.js";
import { runEnrollmentBackfillOnce } from "./enrollment-backfill/run-once.js";
import { runGradingWorkerOnce } from "./grading-worker/run-once.js";
import { runNotificationWorkerOnce } from "./notification-worker/run-once.js";
import { runProcessingWorkerOnce } from "./processing-worker/run-once.js";
import { runSelfPracticeGradingWorkerOnce } from "./self-practice-grading-worker/run-once.js";
import { runSelfPracticeSetupWorkerOnce } from "./self-practice-setup-worker/run-once.js";

const INTERVAL_MS = Number(process.env.WORKER_INTERVAL_MS ?? "15000");

type Stage = { name: string; run: () => Promise<unknown> };

function stages(): Stage[] {
  return [
    { name: "enrollment-backfill", run: runEnrollmentBackfillOnce },
    { name: "assignment-extraction", run: runAssignmentExtractionWorkerOnce },
    { name: "processing", run: runProcessingWorkerOnce },
    { name: "grading", run: runGradingWorkerOnce },
    { name: "notification", run: runNotificationWorkerOnce },
    { name: "self-practice-grading", run: runSelfPracticeGradingWorkerOnce },
    // Self-practice SETUP runs every cycle. With MISTRAL_API_KEY set it does real
    // Mistral OCR; without a key, run-once falls back to a deterministic
    // placeholder extractor (see self-practice-setup-worker/run-once.ts) so the
    // pipeline still completes end-to-end instead of leaving sessions stuck
    // pending forever.
    { name: "self-practice-setup", run: runSelfPracticeSetupWorkerOnce },
  ];
}

function log(payload: Record<string, unknown>): void {
  console.log(JSON.stringify({ at: "worker-loop", ...payload }));
}

async function cycle(): Promise<void> {
  for (const stage of stages()) {
    try {
      const summary = await stage.run();
      log({ level: "info", step: stage.name, summary });
    } catch (error) {
      // Log only the error class — never raw DB/provider text.
      log({
        level: "error",
        step: stage.name,
        error: error instanceof Error ? error.name : "UnknownError",
      });
    }
  }
}

async function main(): Promise<void> {
  if (!process.env.SUPABASE_URL && !process.env.NEXT_PUBLIC_SUPABASE_URL) {
    throw new Error("CONFIG_ERROR: SUPABASE_URL is required");
  }
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error("CONFIG_ERROR: SUPABASE_SERVICE_ROLE_KEY is required");
  }

  let stop = false;
  const shutdown = (signal: string) => {
    log({ level: "info", msg: "shutting down", signal });
    stop = true;
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));

  log({ level: "info", msg: "started", interval_ms: INTERVAL_MS });
  while (!stop) {
    await cycle();
    if (stop) break;
    await new Promise((resolve) => setTimeout(resolve, INTERVAL_MS));
  }
  log({ level: "info", msg: "stopped" });
  process.exit(0);
}

main().catch((error) => {
  console.error(
    JSON.stringify({
      at: "worker-loop",
      level: "fatal",
      error: error instanceof Error ? error.message : String(error),
    }),
  );
  process.exit(1);
});
