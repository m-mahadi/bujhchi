import Link from "next/link";
import { notFound } from "next/navigation";

import { AssignmentSteps } from "../../../../../components/assignment-steps";
import { TeacherTopBar } from "../../../../../components/teacher-top-bar";
import { createServiceSupabaseClient } from "../../../../../lib/api/supabase";
import { requireSession } from "../../../../../lib/auth/require-session";
import { loadTeacherBilling } from "../../../../../lib/teacher/billing";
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

  const service = createServiceSupabaseClient();
  const assignment = await service
    .from("assignments")
    .select("id, title, subject, status, grading_mode")
    .eq("id", id)
    .eq("teacher_id", teacher.data.id)
    .maybeSingle();
  if (assignment.error || !assignment.data) {
    notFound();
  }

  const questionsResult = await service
    .from("assignment_questions")
    .select("id, question_number, question_text, max_marks, display_order")
    .eq("assignment_id", id)
    .eq("is_selected", true)
    .order("display_order", { ascending: true });
  let loadError: string | null = questionsResult.error
    ? "Could not load this assignment's questions. Refresh and try again."
    : null;
  const questions = (questionsResult.data ?? []).map((question) => ({
    question_number: String(question.question_number),
    question_text: question.question_text ?? "",
    max_marks: question.max_marks ?? 0,
  }));
  const totalMarks = questions.reduce((sum, question) => sum + question.max_marks, 0);

  const batchesResult = await supabase
    .from("batches")
    .select("id, name, subject, status")
    .eq("status", "active")
    .order("created_at", { ascending: false });
  if (batchesResult.error) {
    loadError = loadError ?? "Could not load your active batches. Refresh and try again.";
  }
  const batchRows = batchesResult.data ?? [];
  const counts = new Map<string, number>();
  if (batchRows.length > 0) {
    const enrollments = await supabase
      .from("enrollments")
      .select("batch_id, status")
      .in("batch_id", batchRows.map((batch) => batch.id));
    if (enrollments.error) {
      loadError = loadError ?? "Could not load batch enrollment counts. Refresh and try again.";
    }
    for (const enrollment of enrollments.data ?? []) {
      if (enrollment.status === "active") {
        counts.set(enrollment.batch_id, (counts.get(enrollment.batch_id) ?? 0) + 1);
      }
    }
  }
  const batches = batchRows.map((batch) => ({
    id: batch.id,
    name: batch.name,
    subject: batch.subject,
    student_count: counts.get(batch.id) ?? 0,
  }));

  const billing = await loadTeacherBilling(teacher.data.id);
  const balance = billing.status === "ok" ? billing.data.spendable_balance : 0;
  const ready =
    assignment.data.status === "ready" || assignment.data.status === "ready_to_deliver";

  return (
    <div className="page-shell teacher-shell">
      <TeacherTopBar teacherName={teacher.data.full_name} active="assignments" />

      <main className="app-content teacher-page teacher-page--wide detail-content">
        <Link href="/teacher/assignments" className="teacher-page-backlink">
          Back to assignments
        </Link>

        <header className="detail-header">
          <div className="teacher-page-kicker">Deliver</div>
          <h1 className="serif detail-title">{assignment.data.title}</h1>
          <p className="detail-sub">Send this assignment to a batch with a deadline.</p>
        </header>

        <AssignmentSteps current={3} assignmentId={id} />

        {ready ? (
          loadError ? (
            <section className="section-card new-assignment-card">
              <div className="teacher-empty">
                <div className="serif teacher-empty-title">Delivery setup could not load.</div>
                <div className="teacher-empty-copy">{loadError}</div>
                <div className="deliver-success-actions">
                  <Link href={`/teacher/assignments/${id}/deliver`} className="btn btn-primary">
                    Try again
                  </Link>
                  <Link href="/teacher/assignments" className="btn btn-ghost">
                    Back to assignments
                  </Link>
                </div>
              </div>
            </section>
          ) : (
            <DeliverClient
              assignmentId={id}
              assignmentTitle={assignment.data.title}
              subject={assignment.data.subject ?? ""}
              questions={questions}
              totalMarks={totalMarks}
              batches={batches}
              balance={balance}
              gradingMode={assignment.data.grading_mode}
            />
          )
        ) : (
          <section className="section-card new-assignment-card">
            <div className="teacher-empty">
              <div className="serif teacher-empty-title">This assignment is not ready yet.</div>
              <div className="teacher-empty-copy">
                Confirm its questions first, then come back here to deliver it to a batch.
              </div>
              <Link href={`/teacher/assignments/${id}/review`} className="btn btn-primary">
                Confirm questions
              </Link>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
