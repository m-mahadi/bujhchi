import { describe, expect, it } from "vitest";

import type { ExtractQuestionsResult } from "@bujhchi/grading";

import { runAssignmentExtractionWorkerOnce } from "../src/assignment-extraction-worker/run-once";
import type { AssignmentExtractionDeps } from "../src/assignment-extraction-worker/types";

type UpdatePayload = { draft_extraction?: { match_assessment?: { status?: string } } };

/** Minimal hermetic Supabase double: one extracting row + captured update. */
function fakeSupabase(captured: UpdatePayload[]): AssignmentExtractionDeps["supabase"] {
  const blob = { async arrayBuffer() { return new Uint8Array([0x25]).buffer; } };
  const from = () => {
    const q: Record<string, unknown> = {};
    q.select = () => q;
    q.eq = () => q;
    q.not = () => q;
    q.order = () => q;
    q.limit = () =>
      Promise.resolve({ data: [{ id: "a1", qp_storage_path: "qp", ms_storage_path: "ms" }], error: null });
    q.update = (payload: UpdatePayload) => {
      captured.push(payload);
      const chain: Record<string, unknown> = {};
      chain.eq = () => chain;
      chain.then = (resolve: (v: { error: null }) => unknown) => resolve({ error: null });
      return chain;
    };
    return q;
  };
  return {
    from,
    storage: { from: () => ({ download: () => Promise.resolve({ data: blob, error: null }) }) },
  } as unknown as AssignmentExtractionDeps["supabase"];
}

function result(over: Partial<ExtractQuestionsResult>): ExtractQuestionsResult {
  return {
    questions: [
      {
        display_order: 1,
        question_number: "1",
        question_text: "q",
        max_marks: 5,
        mark_scheme_text: "ms",
        mark_scheme_found: true,
        context_page_numbers: [1],
        context_regions: [],
      },
    ],
    qp_paper_code: "9709/12/M/J/23",
    ms_paper_code: "9709/12/M/J/23",
    provider: "mock",
    model: "mock",
    latency_ms: 1,
    ...over,
  };
}

describe("assignment extraction worker — QP/MS match verdict", () => {
  it("persists an ok verdict for a matching paper + mark scheme", async () => {
    const captured: UpdatePayload[] = [];
    const summary = await runAssignmentExtractionWorkerOnce({
      supabase: fakeSupabase(captured),
      extract: async () => result({}),
    });
    expect(summary.extracted).toBe(1);
    expect(captured[0]?.draft_extraction?.match_assessment?.status).toBe("ok");
  });

  it("persists a needs_review verdict when the mark scheme is a different paper", async () => {
    const captured: UpdatePayload[] = [];
    await runAssignmentExtractionWorkerOnce({
      supabase: fakeSupabase(captured),
      extract: async () => result({ ms_paper_code: "9709/22/M/J/23" }),
    });
    expect(captured[0]?.draft_extraction?.match_assessment?.status).toBe("needs_review");
  });
});
