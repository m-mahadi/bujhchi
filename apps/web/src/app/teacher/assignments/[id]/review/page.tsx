import { redirect } from "next/navigation";

import type { MaterialReadUrlsResponse, QuestionReviewResponse } from "@bujhchi/contracts";
import type { Database } from "@bujhchi/db";
import type { SupabaseClient } from "@supabase/supabase-js";

import { handleMaterialReadUrls } from "../../../../../lib/assignments/material-read-urls-handler";
import { handleQuestionReview } from "../../../../../lib/assignments/question-review";
import { AssignmentSteps } from "../../../../../components/assignment-steps";
import { TeacherTopBar } from "../../../../../components/teacher-top-bar";
import { requireSession } from "../../../../../lib/auth/require-session";

import { AssignmentReviewClient } from "./review-client";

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
    return (
      <div className="page-shell">
        <TeacherTopBar teacherName={teacher.data.full_name} />
        <main className="app-content">
          <div className="empty-state">
            Question extraction is not ready yet. Return here after extraction completes.
          </div>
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
