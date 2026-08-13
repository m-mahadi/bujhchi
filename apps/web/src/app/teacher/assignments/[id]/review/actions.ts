"use server";

import { randomUUID } from "node:crypto";

import type { ConfirmQuestionItem } from "@bujhchi/contracts";
import type { ConfirmQuestionsResponse, MaterialReadUrlsResponse } from "@bujhchi/contracts";
import type { Database } from "@bujhchi/db";
import type { SupabaseClient } from "@supabase/supabase-js";

import { handleConfirmQuestions } from "../../../../../lib/assignments/confirm-questions";
import { handleMaterialReadUrls } from "../../../../../lib/assignments/material-read-urls-handler";
import { requireSession } from "../../../../../lib/auth/require-session";

export type ConfirmQuestionsActionState =
  | {
      ok: true;
      totalMaxMarks: number;
      confirmedQuestionCount: number;
    }
  | { ok: false; message: string };

export async function confirmQuestionsAction(
  assignmentId: string,
  questions: ConfirmQuestionItem[],
  acknowledgePaperMismatch = false,
): Promise<ConfirmQuestionsActionState> {
  const { supabase } = await requireSession({ allow: ["teacher"] });
  const accessToken = await currentAccessToken(supabase);
  if (!accessToken) {
    return { ok: false, message: "Your session expired. Sign in again." };
  }

  const response = await handleConfirmQuestions(
    new Request(`http://localhost/api/v1/assignments/${assignmentId}/confirm-questions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
        "Idempotency-Key": randomUUID(),
      },
      body: JSON.stringify({
        assignment_id: assignmentId,
        questions,
        acknowledge_paper_mismatch: acknowledgePaperMismatch,
      }),
    }),
    assignmentId,
  );

  const body = (await response.json()) as Partial<ConfirmQuestionsResponse> & {
    error?: { code?: string };
  };

  if (!response.ok) {
    return { ok: false, message: confirmErrorMessage(body.error?.code) };
  }

  if (
    body.status !== "ready" ||
    body.extraction_status !== "confirmed" ||
    typeof body.total_max_marks !== "number" ||
    typeof body.confirmed_question_count !== "number"
  ) {
    return { ok: false, message: "Could not confirm questions. Please retry." };
  }

  return {
    ok: true,
    totalMaxMarks: body.total_max_marks,
    confirmedQuestionCount: body.confirmed_question_count,
  };
}

export async function refreshMaterialReadUrlsAction(
  assignmentId: string,
): Promise<{ ok: true; urls: MaterialReadUrlsResponse } | { ok: false; message: string }> {
  const { supabase } = await requireSession({ allow: ["teacher"] });
  const accessToken = await currentAccessToken(supabase);
  if (!accessToken) {
    return { ok: false, message: "Your session expired. Sign in again." };
  }

  const response = await handleMaterialReadUrls(
    new Request(`http://localhost/api/v1/assignments/${assignmentId}/material-read-urls`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    }),
    assignmentId,
  );

  const body = (await response.json()) as Partial<MaterialReadUrlsResponse> & {
    error?: { code?: string };
  };

  if (!response.ok) {
    return { ok: false, message: materialUrlsErrorMessage(body.error?.code) };
  }

  if (!body.question_paper?.signed_url || !body.mark_scheme?.signed_url) {
    return { ok: false, message: "Could not refresh document URLs." };
  }

  return { ok: true, urls: body as MaterialReadUrlsResponse };
}

async function currentAccessToken(
  supabase: SupabaseClient<Database>,
): Promise<string | null> {
  const {
    data: { session },
  } = await supabase.auth.getSession();

  return session?.access_token ?? null;
}

function confirmErrorMessage(code: string | undefined): string {
  switch (code) {
    case "VALIDATION_FAILED":
      return "Each selected question needs text, mark scheme, and positive marks.";
    case "ASSIGNMENT_NOT_FOUND":
      return "Assignment was not found.";
    case "ASSIGNMENT_ALREADY_DELIVERED":
      return "This assignment was already delivered.";
    case "EXTRACTION_NOT_READY":
      return "Extraction must finish before you can confirm.";
    case "PAPER_MISMATCH_NOT_ACKNOWLEDGED":
      return "Confirm the question paper and mark scheme match before locking.";
    case "FORBIDDEN":
      return "Only teachers with an active plan can confirm questions.";
    case "IDEMPOTENCY_IN_PROGRESS":
      return "A confirm request is already in progress. Try again in a moment.";
    default:
      return "Could not confirm questions. Please retry.";
  }
}

function materialUrlsErrorMessage(code: string | undefined): string {
  switch (code) {
    case "MATERIAL_NOT_READY":
      return "Upload both PDFs before opening reference documents.";
    case "ASSIGNMENT_NOT_FOUND":
      return "Assignment was not found.";
    case "FORBIDDEN":
      return "Only teachers with an active plan can open reference documents.";
    default:
      return "Could not refresh document URLs.";
  }
}
