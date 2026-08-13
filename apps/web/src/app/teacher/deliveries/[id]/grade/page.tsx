import { forbidden, notFound, redirect } from "next/navigation";
import "katex/dist/katex.min.css";

import { TeacherTopBar } from "../../../../../components/teacher-top-bar";
import { requireSession } from "../../../../../lib/auth/require-session";
import { loadManualGradingDelivery } from "../../../../../lib/teacher/manual-grading-delivery";
import { GradingClient } from "./grading-client";

export default async function GradePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, session } = await requireSession({ allow: ["teacher"] });
  const teacher = await supabase.from("teachers").select("id, full_name").eq("auth_user_id", session.userId).maybeSingle();
  if (!teacher.data) redirect("/login");
  const result = await loadManualGradingDelivery(id, teacher.data.id);
  if (result.status !== "ok") {
    if (result.status === "forbidden") forbidden();
    notFound();
  }
  return (
    <div className="page-shell teacher-shell">
      <TeacherTopBar teacherName={teacher.data.full_name} active="assignments" />
      <GradingClient initial={result.data} />
    </div>
  );
}
