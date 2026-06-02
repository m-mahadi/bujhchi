import { forbidden, notFound, redirect } from "next/navigation";

import { TeacherTopBar } from "../../../../../../components/teacher-top-bar";
import { requireSession } from "../../../../../../lib/auth/require-session";
import {
  loadStudentProgress,
  type StudentProgressDelivery,
} from "../../../../../../lib/teacher/student-progress";

type PageProps = { params: Promise<{ studentId: string; batchId: string }> };

function statusLabel(row: StudentProgressDelivery): string {
  switch (row.row_status) {
    case "graded":
      return "Graded";
    case "missed":
      return "Did not submit";
    case "processing":
      return "Processing";
    case "in_progress":
      return "In progress";
    default:
      return "Not started";
  }
}

export default async function StudentProgressPage({ params }: PageProps) {
  const { studentId, batchId } = await params;
  const { supabase, session } = await requireSession({ allow: ["teacher"] });

  const teacher = await supabase
    .from("teachers")
    .select("id, full_name")
    .eq("auth_user_id", session.userId)
    .maybeSingle();
  if (teacher.error || !teacher.data?.id) {
    redirect("/login");
  }

  const result = await loadStudentProgress(teacher.data.id, studentId, batchId);
  if (result.status === "forbidden") {
    forbidden();
  }
  if (result.status === "not_found") {
    notFound();
  }

  const { data } = result;

  return (
    <div className="page-shell">
      <TeacherTopBar teacherName={teacher.data.full_name} />
      <main className="app-content">
        <div className="results-header">
          <div className="section-kicker">Student progress</div>
          <h1 className="serif results-title">{data.student_name}</h1>
          <div className="results-meta">
            {data.batch_name ? <span>{data.batch_name}</span> : null}
            <span>
              {data.deliveries.length} assignment{data.deliveries.length === 1 ? "" : "s"}
            </span>
          </div>
        </div>

        {data.deliveries.length === 0 ? (
          <div className="empty-state">
            This student has no assignments in this batch yet.
          </div>
        ) : (
          <div className="progress-list">
            {data.deliveries.map((delivery) => (
              <div key={delivery.delivery_id} className="progress-card section-card">
                <div className="progress-card-head">
                  <div>
                    <span className="progress-title">{delivery.assignment_title}</span>
                    <span className={`results-status ${delivery.row_status === "missed" ? "results-status-missed" : ""}`}>
                      {statusLabel(delivery)}
                    </span>
                  </div>
                  <div className="progress-score">
                    {delivery.total_awarded === null ? (
                      <span className="results-cell-dash">—</span>
                    ) : (
                      <span className="results-total-mark">
                        {delivery.total_awarded}
                        <span className="results-cell-max">/{delivery.total_max}</span>
                        {delivery.percent !== null ? (
                          <span className="results-total-pct">{delivery.percent}%</span>
                        ) : null}
                      </span>
                    )}
                  </div>
                </div>
                {delivery.weak_tags.length > 0 ? (
                  <div className="progress-tags">
                    {delivery.weak_tags.map((tag) => (
                      <span key={tag} className="pill">
                        {tag}
                      </span>
                    ))}
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
