import Link from "next/link";
import { TeacherTopBar } from "../../../../../components/teacher-top-bar";
import { requireSession } from "../../../../../lib/auth/require-session";
import { OnlineAssignmentBuilder } from "./online-assignment-builder";

export default async function OnlineAssignmentPage() {
  const { supabase, session } = await requireSession({ allow: ["teacher"] }); const teacher = await supabase.from("teachers").select("full_name").eq("auth_user_id", session.userId).maybeSingle();
  return <div className="page-shell teacher-shell"><TeacherTopBar teacherName={teacher.data?.full_name ?? "Teacher"} active="new" /><main className="app-content teacher-page"><header className="teacher-page-header"><div><div className="teacher-page-kicker">Online assignment</div><h1 className="serif teacher-page-title">Build questions students answer here</h1><p className="teacher-page-subtitle">MCQs grade deterministically. Free responses enter your normal manual rubric queue.</p></div><Link href="/teacher/assignments/new" className="btn btn-ghost">Paper assignment</Link></header><OnlineAssignmentBuilder /></main></div>;
}
