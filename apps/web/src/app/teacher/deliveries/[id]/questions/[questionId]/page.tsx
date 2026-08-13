import Link from "next/link";
import { forbidden, notFound, redirect } from "next/navigation";

import { MathText } from "../../../../../../components/question-content/math-text";
import { TeacherTopBar } from "../../../../../../components/teacher-top-bar";
import { createServiceSupabaseClient } from "../../../../../../lib/api/supabase";
import { requireSession } from "../../../../../../lib/auth/require-session";
import {
  cleanMarkSchemeTextForRender,
  cleanQuestionTextForRender,
} from "../../../../../../lib/question-content/question-text";
import { loadDeliveryFullResults } from "../../../../../../lib/teacher/full-results";

type PageProps = { params: Promise<{ id: string; questionId: string }> };

type Bucket =
  | "full"
  | "partial"
  | "zero"
  | "blank"
  | "unreadable"
  | "failed"
  | "pending"
  | "missed";

export default async function PerQuestionPage({ params }: PageProps) {
  const { id: deliveryId, questionId } = await params;
  const { supabase, session } = await requireSession({ allow: ["teacher"] });

  const teacher = await supabase
    .from("teachers")
    .select("id, full_name")
    .eq("auth_user_id", session.userId)
    .maybeSingle();
  if (teacher.error || !teacher.data?.id) {
    redirect("/login");
  }

  const result = await loadDeliveryFullResults(deliveryId, teacher.data.id);
  if (result.status === "forbidden") forbidden();
  if (result.status === "not_found") notFound();

  const { data } = result;
  const colIndex = data.columns.findIndex((column) => column.assignment_question_id === questionId);
  if (colIndex === -1) notFound();
  const column = data.columns[colIndex]!;

  const service = createServiceSupabaseClient();
  const question = await service
    .from("assignment_questions")
    .select("question_text, topic, subtopic, rubric_notes, max_marks")
    .eq("id", questionId)
    .maybeSingle();
  const questionLoadFailed = Boolean(question.error);

  const counts: Record<Bucket, number> = {
    full: 0,
    partial: 0,
    zero: 0,
    blank: 0,
    unreadable: 0,
    failed: 0,
    pending: 0,
    missed: 0,
  };
  const perStudent: {
    name: string;
    bucket: Bucket;
    awarded: number | null;
    answerId: string | null;
  }[] = [];
  let gradedSum = 0;
  let gradedCount = 0;

  for (const row of data.rows) {
    const cell = row.cells[colIndex];
    if (!cell) continue;
    let bucket: Bucket;
    let awarded: number | null = null;
    let answerId: string | null = null;

    switch (cell.kind) {
      case "graded":
        awarded = cell.awarded;
        answerId = cell.answer_id;
        gradedSum += cell.awarded;
        gradedCount += 1;
        bucket =
          cell.awarded >= column.max_marks ? "full" : cell.awarded <= 0 ? "zero" : "partial";
        break;
      case "blank":
        bucket = "blank";
        answerId = cell.answer_id;
        break;
      case "unreadable":
        bucket = "unreadable";
        answerId = cell.answer_id;
        break;
      case "failed":
        bucket = "failed";
        answerId = cell.answer_id;
        break;
      case "missed":
        bucket = "missed";
        break;
      default:
        bucket = "pending";
    }

    counts[bucket] += 1;
    perStudent.push({ name: row.student_name, bucket, awarded, answerId });
  }

  const average = gradedCount > 0 ? Math.round((gradedSum / gradedCount) * 10) / 10 : null;

  const perColumnAverages = data.columns.map((_, index) => {
    let sum = 0;
    let count = 0;
    for (const row of data.rows) {
      const cell = row.cells[index];
      if (cell && cell.kind === "graded") {
        sum += cell.awarded;
        count += 1;
      }
    }
    return count > 0 ? sum / count / (data.columns[index]!.max_marks || 1) : Number.POSITIVE_INFINITY;
  });
  const thisRatio =
    average !== null && column.max_marks > 0 ? average / column.max_marks : Number.POSITIVE_INFINITY;
  const isWeakest =
    Number.isFinite(thisRatio) && Math.min(...perColumnAverages) === perColumnAverages[colIndex];

  const distSegments: Array<{ bucket: Bucket; label: string; tone: string }> = [
    { bucket: "full", label: "full", tone: "sage" },
    { bucket: "partial", label: "partial", tone: "straw" },
    { bucket: "zero", label: "no marks", tone: "clay" },
    { bucket: "blank", label: "blank", tone: "hair" },
    { bucket: "unreadable", label: "unreadable", tone: "hair" },
  ];
  const distTotal = distSegments.reduce((sum, segment) => sum + counts[segment.bucket], 0);

  const bucketLabel: Record<Bucket, string> = {
    full: "Full marks",
    partial: "Partial",
    zero: "No marks",
    blank: "Left blank",
    unreadable: "Unreadable",
    failed: "Grading failed",
    pending: "Pending",
    missed: "Did not submit",
  };

  return (
    <div className="page-shell teacher-shell">
      <TeacherTopBar teacherName={teacher.data.full_name} active="assignments" />

      <main className="app-content teacher-page teacher-page--wide">
        <nav className="delivery-tabs" aria-label="Delivery views">
          <Link href={`/teacher/deliveries/${deliveryId}/grade`} className="delivery-tab">
            Grade
          </Link>
          <Link href={`/teacher/deliveries/${deliveryId}/diagnosis`} className="delivery-tab">
            Class diagnosis
          </Link>
          <Link href={`/teacher/deliveries/${deliveryId}/results`} className="delivery-tab">
            Full results
          </Link>
          <span className="delivery-tab delivery-tab-active" aria-current="page">
            Per question
          </span>
        </nav>

        <div className="results-header">
          <div className="teacher-page-kicker">{data.assignment_title}</div>
          <h1 className="serif results-title">Per question</h1>
        </div>

        <div className="perq-selector">
          {data.columns.map((entry) => (
            <Link
              key={entry.assignment_question_id}
              href={`/teacher/deliveries/${deliveryId}/questions/${entry.assignment_question_id}`}
              className={`perq-chip${
                entry.assignment_question_id === questionId ? " perq-chip-on" : ""
              }`}
            >
              Q{entry.question_number}
            </Link>
          ))}
        </div>

        <div className="perq-head">
          <div className="perq-head-main">
            <div className="perq-pills">
              <span className="status-pill status-open">Q{column.question_number}</span>
              {!questionLoadFailed && question.data?.topic ? (
                <span className="pill">{question.data.topic}</span>
              ) : null}
              <span className="pill">{column.max_marks} marks</span>
              {isWeakest ? <span className="status-pill status-held">Weakest question</span> : null}
            </div>
            {questionLoadFailed ? (
              <div className="teacher-empty">
                <div className="serif teacher-empty-title">Question text could not load.</div>
                <div className="teacher-empty-copy">
                  The marks below are still available, but refresh before assuming this question
                  has no text or mark scheme.
                </div>
              </div>
            ) : question.data?.question_text ? (
              <div className="serif perq-question">
                <MathText text={cleanQuestionTextForRender(question.data.question_text)} />
              </div>
            ) : (
              <h2 className="serif perq-question">Question {column.question_number}</h2>
            )}
          </div>
          <div className="perq-avg">
            <span className="perq-avg-num">
              {average === null ? "--" : average}
              <span className="perq-avg-max">/{column.max_marks}</span>
            </span>
            <span className="perq-avg-label">Class average</span>
          </div>
        </div>

        <div className="perq-grid">
          <section className="section-card">
            <div className="section-kicker">Mark distribution</div>
            <h3 className="serif section-title">How marks were spread</h3>
            <p className="diagnosis-muted perq-subhint">Across {distTotal} graded answers</p>
            {distTotal === 0 ? (
              <div className="teacher-empty">
                <div className="serif teacher-empty-title">No graded answers yet.</div>
                <div className="teacher-empty-copy">
                  This question will populate once released grades start landing.
                </div>
              </div>
            ) : (
              <>
                <div className="perq-bar" role="img" aria-label="Mark distribution">
                  {distSegments.map((segment) =>
                    counts[segment.bucket] > 0 ? (
                      <span
                        key={segment.bucket}
                        className={`perq-bar-seg perq-seg-${segment.tone}`}
                        style={{ flexGrow: counts[segment.bucket] }}
                      />
                    ) : null,
                  )}
                </div>
                <div className="perq-legend">
                  {distSegments.map((segment) =>
                    counts[segment.bucket] > 0 ? (
                      <span key={segment.bucket} className="perq-legend-item">
                        <span className={`perq-dot perq-seg-${segment.tone}`} />
                        <span>{counts[segment.bucket]}</span> {segment.label}
                      </span>
                    ) : null,
                  )}
                </div>
              </>
            )}

            <div className="perq-students">
              {perStudent
                .slice()
                .sort((left, right) => {
                  const leftScore = left.awarded ?? -1;
                  const rightScore = right.awarded ?? -1;
                  return leftScore - rightScore || left.name.localeCompare(right.name);
                })
                .map((student) => (
                  <div
                    key={`${student.name}-${student.answerId ?? student.bucket}`}
                    className="perq-student-row"
                  >
                    <span className="perq-student-name">{student.name}</span>
                    <span className="perq-student-mark">
                      {student.awarded !== null ? (
                        <span>
                          {student.awarded}/{column.max_marks}
                        </span>
                      ) : (
                        <span className="diagnosis-muted">{bucketLabel[student.bucket]}</span>
                      )}
                    </span>
                    {student.answerId ? (
                      <Link
                        href={`/teacher/answers/${student.answerId}/evidence`}
                        className="perq-student-link"
                      >
                        View
                      </Link>
                    ) : (
                      <span />
                    )}
                  </div>
                ))}
            </div>
          </section>

          <section className="section-card">
            <div className="section-kicker">Mark scheme</div>
            <h3 className="serif section-title">What the answer should contain</h3>
            {questionLoadFailed ? (
              <p className="form-error">
                Could not load this question's mark scheme. Refresh and try again.
              </p>
            ) : question.data?.rubric_notes ? (
              <div className="serif perq-rubric">
                <MathText text={cleanMarkSchemeTextForRender(question.data.rubric_notes)} />
              </div>
            ) : (
              <p className="diagnosis-muted">No mark scheme recorded for this question.</p>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
