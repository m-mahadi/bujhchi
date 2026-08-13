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

import { pathToFileURL } from "node:url";

import { runAssignmentExtractionWorkerOnce } from "./assignment-extraction-worker/run-once.js";
import { runAiAssistWorkerOnce } from "./ai-assist-worker/run-once.js";
import { runEnrollmentBackfillOnce } from "./enrollment-backfill/run-once.js";
import { runGradingWorkerOnce } from "./grading-worker/run-once.js";
import { runLiveGradingWorkerOnce } from "./live-grading-worker/run-once.js";
import { runNotificationWorkerOnce } from "./notification-worker/run-once.js";
import { runProcessingWorkerOnce } from "./processing-worker/run-once.js";
import { runSelfPracticeGradingWorkerOnce } from "./self-practice-grading-worker/run-once.js";
import { runSelfPracticeSetupWorkerOnce } from "./self-practice-setup-worker/run-once.js";

// Idle poll: how long to wait when every queue was empty last cycle.
const INTERVAL_MS = Number(process.env.WORKER_INTERVAL_MS ?? "15000");
// Busy poll: when a cycle actually did work there may be more queued (each
// run-once drains only a bounded chunk), so loop again almost immediately
// instead of sleeping the full idle interval. This drains a backlog in
// ~BUSY_INTERVAL_MS steps rather than INTERVAL_MS steps, without adding any
// idle polling load. Lower-bounded to a small value to avoid a hot loop.
const BUSY_INTERVAL_MS = Math.max(50, Number(process.env.WORKER_BUSY_INTERVAL_MS ?? "500"));

type Stage = { name: string; run: () => Promise<unknown> };

// A stage "did work" if any counter in its summary is non-zero (every run-once
// returns a summary of activity counters initialised to 0).
export function summaryIsBusy(summary: unknown): boolean {
  if (summary === null || typeof summary !== "object") return false;
  return Object.values(summary as Record<string, unknown>).some(
    (value) => typeof value === "number" && value > 0,
  );
}

function stages(): Stage[] {
  return [
    { name: "enrollment-backfill", run: runEnrollmentBackfillOnce },
    { name: "assignment-extraction", run: runAssignmentExtractionWorkerOnce },
    { name: "processing", run: runProcessingWorkerOnce },
    { name: "grading", run: runGradingWorkerOnce },
    // Live (pre-deadline) assignment grading — students see per-question
    // feedback as they scan; the deadline run remains the safety net.
    { name: "live-grading", run: runLiveGradingWorkerOnce },
    { name: "ai-assist", run: runAiAssistWorkerOnce },
    { name: "notification", run: runNotificationWorkerOnce },
    { name: "self-practice-grading", run: runSelfPracticeGradingWorkerOnce },
    // Self-practice SETUP runs every cycle. The default run-once path uses the
    // Gemini-backed extractor; tests can still inject deterministic extractors
    // through the worker deps.
    { name: "self-practice-setup", run: runSelfPracticeSetupWorkerOnce },
  ];
}

function log(payload: Record<string, unknown>): void {
  console.log(JSON.stringify({ at: "worker-loop", ...payload }));
}

// Returns true if any stage did work this cycle (so the loop should poll again
// quickly rather than idling).
async function cycle(): Promise<boolean> {
  let busy = false;
  for (const stage of stages()) {
    try {
      const summary = await stage.run();
      if (summaryIsBusy(summary)) busy = true;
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
  return busy;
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

  log({
    level: "info",
    msg: "started",
    interval_ms: INTERVAL_MS,
    busy_interval_ms: BUSY_INTERVAL_MS,
  });
  while (!stop) {
    const busy = await cycle();
    if (stop) break;
    await new Promise((resolve) => setTimeout(resolve, busy ? BUSY_INTERVAL_MS : INTERVAL_MS));
  }
  log({ level: "info", msg: "stopped" });
  process.exit(0);
}

const isMain =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMain) {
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
}
