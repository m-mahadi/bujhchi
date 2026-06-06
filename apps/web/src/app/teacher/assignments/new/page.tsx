import Link from "next/link";

import { AssignmentSteps } from "../../../../components/assignment-steps";
import { TeacherTopBar } from "../../../../components/teacher-top-bar";
import { requireSession } from "../../../../lib/auth/require-session";
import { NewAssignmentClient } from "./new-assignment-client";

export default async function NewAssignmentPage() {
  const { supabase, session } = await requireSession({ allow: ["teacher", "admin"] });
  const teacher = await supabase
    .from("teachers")
    .select("full_name")
    .eq("auth_user_id", session.userId)
    .maybeSingle();

  return (
    <div className="page-shell">
      <TeacherTopBar teacherName={teacher.data?.full_name ?? "Teacher"} active="new" />
      <main className="app-content detail-content">
        <div className="detail-breadcrumb">
          <Link href="/teacher/home">← Home</Link>
        </div>
        <header className="detail-header">
          <div className="section-kicker">New assignment</div>
          <h1 className="serif detail-title">Create an assignment</h1>
          <p className="detail-sub">
            Name the assignment, then add its questions and mark schemes. You can deliver it to a
            batch once the questions are confirmed.
          </p>
        </header>

        <AssignmentSteps current={1} />
        <section className="section-card new-assignment-card">
          <NewAssignmentClient />
        </section>
      </main>
    </div>
  );
}
