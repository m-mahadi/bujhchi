import Link from "next/link";
import { forbidden, notFound, redirect } from "next/navigation";

import { TeacherTopBar } from "../../../../../components/teacher-top-bar";
import { requireSession } from "../../../../../lib/auth/require-session";
import { loadDeliveryClassDiagnosis } from "../../../../../lib/teacher/class-diagnosis";

type PageProps = { params: Promise<{ id: string }> };

export default async function ClassDiagnosisPage({ params }: PageProps) {
  const { id: deliveryId } = await params;
  const { supabase, session } = await requireSession({ allow: ["teacher"] });

  const teacher = await supabase
    .from("teachers")
    .select("id, full_name")
    .eq("auth_user_id", session.userId)
    .maybeSingle();

  if (teacher.error || !teacher.data?.id) {
    redirect("/login");
  }

  const result = await loadDeliveryClassDiagnosis(deliveryId, teacher.data.id);
  if (result.status === "forbidden") {
    forbidden();
  }
  if (result.status === "not_found") {
    notFound();
  }

  const { data } = result;
  const diagnosis = data.diagnosis;

  return (
    <div className="page-shell teacher-shell">
      <TeacherTopBar teacherName={teacher.data.full_name} active="assignments" />

      <main className="app-content teacher-page teacher-page--wide">
        <div className="results-header">
          <div className="teacher-page-kicker">Class diagnosis</div>
          <h1 className="serif results-title">{data.assignment_title}</h1>
          <div className="results-meta">
            {data.batch_name ? <span>{data.batch_name}</span> : null}
            {data.generated_at ? (
              <span>Generated {new Date(data.generated_at).toLocaleString()}</span>
            ) : null}
          </div>
        </div>

        <nav className="delivery-tabs" aria-label="Delivery views">
          <Link href={`/teacher/deliveries/${deliveryId}/results`} className="delivery-tab">
            Full results
          </Link>
          <span className="delivery-tab delivery-tab-active" aria-current="page">
            Class diagnosis
          </span>
        </nav>

        {!diagnosis ? (
          <div className="section-card">
            <div className="teacher-empty">
              <div className="serif teacher-empty-title">Diagnosis is still on its way.</div>
              <div className="teacher-empty-copy">
                It is generated automatically after grading finishes for this delivery.
              </div>
            </div>
          </div>
        ) : (
          <div className="diagnosis-layout">
            <p className="serif diagnosis-summary">{diagnosis.summary_sentence}</p>

            <div className="diagnosis-stat-row">
              <div className="diagnosis-stat">
                <span className="diagnosis-stat-num">{diagnosis.eligible_student_count}</span>
                <span className="diagnosis-stat-label">Graded</span>
              </div>
              <div className="diagnosis-stat">
                <span className="diagnosis-stat-num">{diagnosis.excluded_student_count}</span>
                <span className="diagnosis-stat-label">Blank / unreadable</span>
              </div>
            </div>

            <section className="section-card">
              <div className="section-kicker">Top weak points</div>
              {diagnosis.top_weak_points.length === 0 ? (
                <p className="diagnosis-muted">No recurring weak points stood out.</p>
              ) : (
                <ul className="diagnosis-list">
                  {diagnosis.top_weak_points.map((weak) => (
                    <li key={weak.tag} className="diagnosis-weak-row">
                      <span className="diagnosis-weak-tag">{weak.tag}</span>
                      <span className="diagnosis-weak-meta">
                        {weak.affected_students} student
                        {weak.affected_students === 1 ? "" : "s"} · {weak.average_marks_lost} avg
                        marks lost
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <div className="teacher-page-grid teacher-page-grid--split">
              <section className="section-card">
                <div className="section-kicker">Students to check in</div>
                {diagnosis.students_to_check_in.length === 0 ? (
                  <p className="diagnosis-muted">No students flagged.</p>
                ) : (
                  <ul className="diagnosis-list">
                    {diagnosis.students_to_check_in.map((student) => (
                      <li key={student.student_id} className="diagnosis-student-row">
                        <Link
                          className="diagnosis-student-name"
                          href={`/teacher/students/${student.student_id}/batches/${data.batch_id}`}
                        >
                          {student.student_name}
                        </Link>
                        <span className="diagnosis-student-reason">{student.reason}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section className="section-card">
                <div className="section-kicker">Notable performance</div>
                {diagnosis.notable_performance.length === 0 ? (
                  <p className="diagnosis-muted">No standout performers this time.</p>
                ) : (
                  <ul className="diagnosis-list">
                    {diagnosis.notable_performance.map((student) => (
                      <li key={student.student_id} className="diagnosis-student-row">
                        <Link
                          className="diagnosis-student-name"
                          href={`/teacher/students/${student.student_id}/batches/${data.batch_id}`}
                        >
                          {student.student_name}
                        </Link>
                        <span className="diagnosis-student-reason">{student.note}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
