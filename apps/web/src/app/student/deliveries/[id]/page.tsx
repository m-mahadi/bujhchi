import "katex/dist/katex.min.css";

import Link from "next/link";
import { notFound } from "next/navigation";

import { Logo } from "../../../../components/logo";
import { MathText } from "../../../../components/question-content/math-text";
import { SignOutButton } from "../../../../components/sign-out-button";
import { requireSession } from "../../../../lib/auth/require-session";
import { createQuestionPdfSignedUrlFromPath } from "../../../../lib/question-bank/pdf";
import { cleanQuestionTextForRender } from "../../../../lib/question-content/question-text";
import { getStudentDelivery } from "../../../../lib/student/deliveries";
import { QUESTION_PDF_READ_URL_TTL_SECONDS } from "../../../../lib/student/question-pdf";
import { RegradeRequestForm } from "./regrade-request-form";
import { ReleasedAnnotations } from "./released-annotations";
import { OnlineResponseForm } from "./online-response-form";

type PageProps = { params: Promise<{ id: string }> };

function statusLabel(status: string): { label: string; tone: string } {
  switch (status) {
    case "results_ready":
      return { label: "Results ready", tone: "sage" };
    case "submitted":
    case "locked_for_processing":
      return { label: "Submitted", tone: "straw" };
    case "in_progress":
      return { label: "In progress", tone: "accent" };
    case "missed_not_submitted":
      return { label: "Missed", tone: "clay" };
    default:
      return { label: "Not started", tone: "accent" };
  }
}

function dueLabel(deadline: string): string {
  const ms = Date.parse(deadline);
  if (!Number.isFinite(ms)) return "";
  const d = new Date(ms);
  const days = Math.ceil((ms - Date.now()) / 86_400_000);
  const date = d.toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  if (days < 0) return `Past due · ${date}`;
  if (days === 0) return `Due today · ${date}`;
  return `Due ${date} · ${days} day${days === 1 ? "" : "s"} left`;
}

export default async function StudentDeliveryPage({ params }: PageProps) {
  const { id } = await params;
  const { supabase } = await requireSession({ allow: ["student"] });

  const { data: student } = await supabase.from("students").select("id, full_name").maybeSingle();
  if (!student?.id) {
    notFound();
  }

  const delivery = await getStudentDelivery(student.id, id);
  if (!delivery) {
    notFound();
  }

  const questionPdfUrls = new Map(
    (
      await Promise.all(
        delivery.questions.map(async (question) => {
          if (!question.question_pdf_path || !question.submission_answer_id) {
            return null;
          }

          const signedUrl = await createQuestionPdfSignedUrlFromPath(
            question.question_pdf_path,
            QUESTION_PDF_READ_URL_TTL_SECONDS,
          );
          return signedUrl ? ([question.submission_answer_id, signedUrl] as const) : null;
        }),
      )
    ).filter((entry): entry is [string, string] => entry !== null),
  );

  const status = statusLabel(delivery.submission_status);
  const isResults = delivery.submission_status === "results_ready";
  const isOpen =
    delivery.submission_status === "in_progress" || delivery.submission_status === "not_started";
  const isOnline = delivery.questions.some((question) => question.response_type !== "file_upload");
  const answerIds = delivery.questions.map((question) => question.submission_answer_id).filter(Boolean);
  const regrades = answerIds.length ? await supabase.from("answer_regrade_requests").select("submission_answer_id, status").in("submission_answer_id", answerIds).in("status", ["open", "resolved"]) : { data: [] };
  const regradeStatus = new Map((regrades.data ?? []).map((request) => [request.submission_answer_id, request.status]));

  return (
    <div className="page-shell bj-dark">
      <header className="app-topbar student-topbar">
        <Logo size={17} />
        <div className="app-topbar-end">
          <span className="app-topbar-name">{student.full_name ?? "Student"}</span>
          <SignOutButton />
        </div>
      </header>

      <main className="app-content stu-main">
        <div className="detail-breadcrumb">
          <Link href="/student/home">← Your assignments</Link>
        </div>

        <header className="stu-detail-head">
          <div>
            <span className="pill">{delivery.batch_name}</span>
            <h1 className="serif stu-detail-title">{delivery.assignment_title}</h1>
            <p className="stu-row-meta">
              {delivery.question_count}{" "}{delivery.question_count === 1 ? "question" : "questions"} · {delivery.total_max_marks} marks ·{" "}
              {dueLabel(delivery.deadline)}
            </p>
          </div>
          <span className={`status-pill status-${delivery.submission_status}`}>{status.label}</span>
        </header>

        {isResults ? (
          <div className="stu-banner stu-banner-sage">
            Your work has been marked. Review each question below, read your teacher&apos;s
            feedback, and request a regrade here if something needs another look.
          </div>
        ) : isOpen ? (
          <div className="stu-banner">
            {isOnline ? (
              <>Answer each question here. Your saved responses can be updated until the deadline.</>
            ) : (
              <>Read the questions below, then photograph and upload your handwritten answers in the{" "}<strong>Bujhchi mobile app</strong> to submit before the deadline.</>
            )}
          </div>
        ) : (
          <div className="stu-banner">
            Your answers are in. You&apos;ll get a notification when results are ready.
          </div>
        )}

        <section className="section-card stu-card">
          <div className="section-kicker">Questions</div>
          <h2 className="serif section-title">What this assignment asks</h2>
          {delivery.questions.length === 0 ? (
            <div className="empty-state">No questions to show for this assignment.</div>
          ) : (
            <ol className="stu-questions">
              {delivery.questions.map((q) => {
                const questionPdfUrl = questionPdfUrls.get(q.submission_answer_id);

                return (
                  <li key={`${q.display_order}-${q.question_number}`} className="stu-question">
                    <div className="stu-question-head">
                      <span className="results-mono stu-question-num">Q{q.question_number}</span>
                      <span className="stu-question-marks">{q.max_marks} marks</span>
                    </div>

                    {questionPdfUrl ? (
                      <div className="stu-question-paper">
                        <iframe
                          title={`Question ${q.question_number} PDF`}
                          src={questionPdfUrl}
                          className="stu-question-pdf"
                          loading="lazy"
                        />
                      </div>
                    ) : q.question_text ? (
                      <div className="stu-question-rendered">
                        <MathText text={cleanQuestionTextForRender(q.question_text)} />
                      </div>
                    ) : (
                      <p className="stu-row-meta">See the question paper in the app.</p>
                    )}

                    {q.question_pdf_path && !questionPdfUrl ? (
                      <p className="stu-question-note">Question PDF unavailable.</p>
                    ) : null}
                    {isOpen && (q.response_type === "mcq" || q.response_type === "free_response") ? <OnlineResponseForm answerId={q.submission_answer_id} type={q.response_type} options={q.online_options} existing={q.online_response} /> : null}
                    {isResults ? <div className="stu-result-inline"><strong>{q.awarded_marks ?? 0}/{q.max_marks}</strong>{q.applied_rubric_items.length ? <ul className="stu-applied-rubric" aria-label="Marks awarded">{q.applied_rubric_items.map((item, index) => <li key={`${item.label}-${index}`}><span>{item.label}</span><b>{item.points > 0 ? "+" : ""}{item.points}</b></li>)}</ul> : null}{q.student_feedback ? <p>{q.student_feedback}</p> : null}<ReleasedAnnotations imageIds={q.answer_image_ids} annotations={q.annotations} /><RegradeRequestForm answerId={q.submission_answer_id} existingStatus={regradeStatus.get(q.submission_answer_id)} /></div> : null}
                  </li>
                );
              })}
            </ol>
          )}
        </section>
      </main>
    </div>
  );
}
