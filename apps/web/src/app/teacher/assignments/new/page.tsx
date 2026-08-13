import Link from "next/link";

import { TeacherTopBar } from "../../../../components/teacher-top-bar";
import { requireSession } from "../../../../lib/auth/require-session";
import { listSubjects } from "../../../../lib/teacher/question-bank";
import { NewAssignmentClient } from "./new-assignment-client";

export default async function NewAssignmentPage() {
  const { supabase, session } = await requireSession({ allow: ["teacher", "admin"] });
  const teacher = await supabase
    .from("teachers")
    .select("full_name")
    .eq("auth_user_id", session.userId)
    .maybeSingle();
  let subjects: Awaited<ReturnType<typeof listSubjects>> = [];
  let subjectLoadError: string | null = null;
  try {
    subjects = await listSubjects();
  } catch {
    subjectLoadError = "Could not load the question bank subjects. Refresh and try again.";
  }

  return (
    <div className="page-shell teacher-shell">
      <TeacherTopBar teacherName={teacher.data?.full_name ?? "Teacher"} active="new" />

      <main className="app-content teacher-page teacher-page--wide">
        <header className="teacher-page-header">
          <div className="teacher-page-header-copy">
            <div className="teacher-page-kicker">New assignment</div>
            <h1 className="serif teacher-page-title">Create a new assignment</h1>
            <p className="teacher-page-subtitle">
              Build from the question bank, or upload your own question paper and mark scheme for
              AI extraction.
            </p>
          </div>
          <Link href="/teacher/assignments/new/online" className="btn btn-primary">Build online assignment</Link>
        </header>

        {subjectLoadError ? (
          <section className="section-card">
            <div className="teacher-empty">
              <div className="serif teacher-empty-title">Question bank could not load.</div>
              <div className="teacher-empty-copy">{subjectLoadError}</div>
              <div className="deliver-success-actions">
                <Link href="/teacher/assignments/new" className="btn btn-primary">
                  Try again
                </Link>
                <Link href="/teacher/assignments" className="btn btn-ghost">
                  Back to assignments
                </Link>
              </div>
            </div>
          </section>
        ) : (
          <NewAssignmentClient subjects={subjects} />
        )}
      </main>
    </div>
  );
}
