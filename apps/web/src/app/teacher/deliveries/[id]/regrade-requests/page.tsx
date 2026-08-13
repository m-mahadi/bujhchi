import { forbidden, notFound, redirect } from "next/navigation";

import { TeacherTopBar } from "../../../../../components/teacher-top-bar";
import { requireSession } from "../../../../../lib/auth/require-session";
import { loadTeacherRegradeRequests } from "../../../../../lib/teacher/regrade-requests";
import { RegradeQueue } from "./regrade-queue";

export default async function RegradeRequestsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params; const { supabase, session } = await requireSession({ allow: ["teacher"] });
  const teacher = await supabase.from("teachers").select("id, full_name").eq("auth_user_id", session.userId).maybeSingle();
  if (!teacher.data) redirect("/login");
  const result = await loadTeacherRegradeRequests(id, teacher.data.id);
  if (result.status === "not_found") notFound(); if (result.status === "forbidden") forbidden();
  return <div className="page-shell teacher-shell"><TeacherTopBar teacherName={teacher.data.full_name} active="assignments" /><main className="app-content teacher-page"><header className="teacher-page-header"><div><div className="teacher-page-kicker">Regrade requests</div><h1 className="serif teacher-page-title">Student review queue</h1><p className="teacher-page-subtitle">Adjust the rubric result, explain the decision, then close the request.</p></div></header><RegradeQueue deliveryId={id} initial={result.data} /></main></div>;
}
