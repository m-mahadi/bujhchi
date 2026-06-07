import { redirect } from "next/navigation";

import type { MaterialReadUrlsResponse, QuestionReviewResponse } from "@bujhchi/contracts";
import type { Database } from "@bujhchi/db";
import type { SupabaseClient } from "@supabase/supabase-js";

import { handleMaterialReadUrls } from "../../../../../lib/assignments/material-read-urls-handler";
import { handleQuestionReview } from "../../../../../lib/assignments/question-review";
import { AssignmentSteps } from "../../../../../components/assignment-steps";
import { TeacherTopBar } from "../../../../../components/teacher-top-bar";
import { requireSession } from "../../../../../lib/auth/require-session";
import { createServiceSupabaseClient } from "../../../../../lib/api/supabase";

import { AssignmentReviewClient } from "./review-client";
import { ExtractionStatusPanel } from "./extraction-status-panel";

type PageProps = { params: Promise<{ id: string }> };

export default async function AssignmentReviewPage({ params }: PageProps) {
  const { id: assignmentId } = await params;
  const { supabase, session } = await requireSession({ allow: ["teacher"] });

  const teacher = await supabase
    .from("teachers")
    .select("id, full_name")
    .eq("auth_user_id", session.userId)
    .maybeSingle();

  if (teacher.error || !teacher.data?.id) {
    redirect("/login");
  }

  const accessToken = await currentAccessToken(supabase);
  if (!accessToken) {
    redirect("/login");
  }

  const reviewResponse = await handleQuestionReview(
    new Request(`http://localhost/api/v1/assignments/${assignmentId}/question-review`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    }),
    assignmentId,
  );

  if (reviewResponse.status === 404) {
    redirect("/teacher/home");
  }

  if (reviewResponse.status === 409) {
    // Not extracted/confirmed yet — read the precise status to show a live
    // "extracting" (auto-refresh) or "failed" (retry) state instead of a dead end.
    const service = createServiceSupabaseClient();
    const statusRow = await service
      .from("assignments")
      .select("extraction_status, draft_extraction")
      .eq("id", assignmentId)
      .eq("teacher_id", teacher.data.id)
      .maybeSingle();

    const extractionStatus = statusRow.data?.extraction_status;
    const panelStatus =
      extractionStatus === "failed"
        ? "failed"
        : extractionStatus === "extracting"
          ? "extracting"
          : "pending";
    const draft = statusRow.data?.draft_extraction as
      | { extraction_error?: { message?: string } }
      | null;
    const errorMessage = draft?.extraction_error?.message ?? null;

    return (
      <div className="page-shell">
        <TeacherTopBar teacherName={teacher.data.full_name} />
        <main className="app-content">
          <AssignmentSteps current={2} />
          <ExtractionStatusPanel
            assignmentId={assignmentId}
            status={panelStatus}
            errorMessage={panelStatus === "failed" ? errorMessage : null}
          />
        </main>
      </div>
    );
  }

  if (!reviewResponse.ok) {
    return (
      <div className="page-shell">
        <TeacherTopBar teacherName={teacher.data.full_name} />
        <main className="app-content">
          <div className="empty-state">
            Only teachers with an active plan can review assignment questions.
          </div>
        </main>
      </div>
    );
  }

  const review = (await reviewResponse.json()) as QuestionReviewResponse;
  const materialResponse = await handleMaterialReadUrls(
    new Request(`http://localhost/api/v1/assignments/${assignmentId}/material-read-urls`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    }),
    assignmentId,
  );
  const materialUrls = materialResponse.ok
    ? ((await materialResponse.json()) as MaterialReadUrlsResponse)
    : null;

  return (
    <div className="page-shell">
      <TeacherTopBar teacherName={teacher.data.full_name} />
      <main className="app-content">
        <AssignmentSteps current={2} />
        <AssignmentReviewClient
          assignmentId={assignmentId}
          initialReview={review}
          initialMaterialUrls={materialUrls}
        />
      </main>
    </div>
  );
}

async function currentAccessToken(supabase: SupabaseClient<Database>): Promise<string | null> {
  const {
    data: { session },
  } = await supabase.auth.getSession();

  return session?.access_token ?? null;
}
