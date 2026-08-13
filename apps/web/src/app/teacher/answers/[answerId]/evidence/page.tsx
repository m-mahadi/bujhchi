import { forbidden, notFound, redirect } from "next/navigation";

import { MathText } from "../../../../../components/question-content/math-text";
import { TeacherTopBar } from "../../../../../components/teacher-top-bar";
import { requireSession } from "../../../../../lib/auth/require-session";
import { loadAnswerEvidence } from "../../../../../lib/evidence/answer-evidence";
import { cleanQuestionTextForRender } from "../../../../../lib/question-content/question-text";
import { EvidenceBackButton } from "./evidence-back-button";

type PageProps = { params: Promise<{ answerId: string }> };

export default async function AnswerEvidencePage({ params }: PageProps) {
  const { answerId } = await params;
  const { supabase, session } = await requireSession({ allow: ["teacher"] });

  const teacher = await supabase
    .from("teachers")
    .select("id, full_name")
    .eq("auth_user_id", session.userId)
    .maybeSingle();
  if (teacher.error || !teacher.data?.id) {
    redirect("/login");
  }

  const result = await loadAnswerEvidence(teacher.data.id, answerId);
  if (result.status === "forbidden") {
    forbidden();
  }
  if (result.status === "not_found") {
    notFound();
  }

  const { data } = result;
  const marks =
    data.awarded_marks === null ? `—/${data.max_marks}` : `${data.awarded_marks}/${data.max_marks}`;

  return (
    <div className="page-shell teacher-shell">
      <TeacherTopBar teacherName={teacher.data.full_name} active="assignments" />
      <main className="app-content teacher-page teacher-page--wide">
        <EvidenceBackButton />

        <div className="results-header">
          <div className="teacher-page-kicker">Answer evidence</div>
          <h1 className="serif results-title">
            {data.student_name} · Q{data.question_number}
          </h1>
          <div className="results-meta">
            <span>
              Marks <span className="results-mono">{marks}</span>
            </span>
          </div>
        </div>

        <div className="evidence-layout">
          <section className="evidence-images">
            {data.images.length === 0 ? (
              <div className="empty-state">No answer images were uploaded for this question.</div>
            ) : (
              data.images.map((image) => (
                <img
                  key={image.page_order}
                  className="evidence-image"
                  src={image.signed_url}
                  alt={`Answer page ${image.page_order}`}
                />
              ))
            )}
          </section>

          <aside className="evidence-side">
            {data.question_text ? (
              <section className="section-card">
                <div className="section-kicker">Question</div>
                <div className="evidence-question">
                  <MathText text={cleanQuestionTextForRender(data.question_text)} />
                </div>
              </section>
            ) : null}

            <section className="section-card">
              <div className="section-kicker">Teacher feedback</div>
              {data.teacher_feedback ? (
                <p className="evidence-feedback">{data.teacher_feedback}</p>
              ) : (
                <p className="diagnosis-muted">No feedback recorded for this answer.</p>
              )}
              {data.tags.length > 0 ? (
                <div className="progress-tags">
                  {data.tags.map((tag) => (
                    <span key={tag} className="pill">
                      {tag}
                    </span>
                  ))}
                </div>
              ) : null}
            </section>
          </aside>
        </div>
      </main>
    </div>
  );
}
