import Link from "next/link";
import { notFound } from "next/navigation";

import { AssignmentSteps } from "../../../../../components/assignment-steps";
import { TeacherTopBar } from "../../../../../components/teacher-top-bar";
import { requireSession } from "../../../../../lib/auth/require-session";
import { DeliverClient } from "./deliver-client";

export default async function DeliverAssignmentPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { supabase, session } = await requireSession({ allow: ["teacher", "admin"] });

  const teacher = await supabase
    .from("teachers")
    .select("id, full_name")
    .eq("auth_user_id", session.userId)
    .maybeSingle();
  if (teacher.error || !teacher.data?.id) {
    notFound();
  }

  const assignment = await supabase
    .from("assignments")
    .select("id, title, status")
    .eq("id", id)
    .maybeSingle();
  if (assignment.error || !assignment.data) {
    notFound();
  }

  const batchesResult = await supabase
    .from("batches")
    .select("id, name, subject, status")
    .eq("status", "active")
    .order("created_at", { ascending: false });
  const batches = (batchesResult.data ?? []).map((b) => ({
    id: b.id,
    name: b.name,
    subject: b.subject,
  }));

  const ready = assignment.data.status === "ready" || assignment.data.status === "ready_to_deliver";

  return (
    <div className="page-shell">
      <TeacherTopBar teacherName={teacher.data.full_name} />
      <main className="app-content detail-content">
        <div className="detail-breadcrumb">
          <Link href="/teacher/home">← Home</Link>
        </div>
        <header className="detail-header">
          <div className="section-kicker">Deliver</div>
          <h1 className="serif detail-title">{assignment.data.title}</h1>
          <p className="detail-sub">Send this assignment to a batch with a deadline.</p>
        </header>

        <AssignmentSteps current={3} />

        <section className="section-card new-assignment-card">
          {ready ? (
            <DeliverClient assignmentId={id} batches={batches} />
          ) : (
            <div className="empty-state">
              This assignment isn&apos;t ready to deliver yet.{" "}
              <Link href={`/teacher/assignments/${id}/review`}>Confirm its questions first</Link>,
              then come back here to deliver it.
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
