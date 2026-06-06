import Link from "next/link";
import { forbidden, notFound, redirect } from "next/navigation";

import { TeacherTopBar } from "../../../../../../components/teacher-top-bar";
import { createServiceSupabaseClient } from "../../../../../../lib/api/supabase";
import { requireSession } from "../../../../../../lib/auth/require-session";
import { loadDeliveryFullResults } from "../../../../../../lib/teacher/full-results";

type PageProps = { params: Promise<{ id: string; questionId: string }> };

type Bucket = "full" | "partial" | "zero" | "blank" | "unreadable" | "failed" | "pending" | "missed";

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
  const colIndex = data.columns.findIndex((c) => c.assignment_question_id === questionId);
  if (colIndex === -1) notFound();
  const column = data.columns[colIndex]!;

  // Ownership is already confirmed by loadDeliveryFullResults returning "ok", and
  // questionId is one of this delivery's columns — so this question is the teacher's
  // own content. This is a teacher-only page, so the mark scheme (rubric_notes) is fine to show.
  const service = createServiceSupabaseClient();
  const q = await service
    .from("assignment_questions")
    .select("question_text, topic, subtopic, rubric_notes, max_marks")
    .eq("id", questionId)
    .maybeSingle();

  // Compute per-question buckets + average from the released grid rows.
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
  let gradedN = 0;

  for (const row of data.rows) {
    const cell = row.cells[colIndex];
    if (!cell) continue;
    let bucket: Bucket;
    let awarded: number | null = null;
    let answerId: string | null = null;
    switch (cell.kind) {
      case "graded": {
        awarded = cell.awarded;
        answerId = cell.answer_id;
        gradedSum += cell.awarded;
        gradedN += 1;
        bucket = cell.awarded >= column.max_marks ? "full" : cell.awarded <= 0 ? "zero" : "partial";
        break;
      }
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

  const average = gradedN > 0 ? Math.round((gradedSum / gradedN) * 10) / 10 : null;

  // Is this the weakest question in the delivery? (lowest per-question average)
  const perColAverages = data.columns.map((_, idx) => {
    let s = 0;
    let n = 0;
    for (const row of data.rows) {
      const c = row.cells[idx];
      if (c && c.kind === "graded") {
        s += c.awarded;
        n += 1;
      }
    }
    return n > 0 ? s / n / (data.columns[idx]!.max_marks || 1) : Number.POSITIVE_INFINITY;
  });
  const thisRatio =
    average !== null && column.max_marks > 0 ? average / column.max_marks : Number.POSITIVE_INFINITY;
  const isWeakest =
    Number.isFinite(thisRatio) && Math.min(...perColAverages) === perColAverages[colIndex];

  const distSegments: { bucket: Bucket; label: string; tone: string }[] = [
    { bucket: "full", label: "full", tone: "sage" },
    { bucket: "partial", label: "partial", tone: "straw" },
    { bucket: "zero", label: "no marks", tone: "clay" },
    { bucket: "blank", label: "blank", tone: "hair" },
    { bucket: "unreadable", label: "unreadable", tone: "hair" },
  ];
  const distTotal = distSegments.reduce((s, seg) => s + counts[seg.bucket], 0);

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
    <div className="page-shell">
      <TeacherTopBar teacherName={teacher.data.full_name} />
      <main className="app-content">
        <nav className="delivery-tabs" aria-label="Delivery views">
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
          <div className="section-kicker">{data.assignment_title}</div>
          <h1 className="serif results-title">Per question</h1>
        </div>

        {/* Question selector */}
        <div className="perq-selector">
          {data.columns.map((c) => (
            <Link
              key={c.assignment_question_id}
              href={`/teacher/deliveries/${deliveryId}/questions/${c.assignment_question_id}`}
              className={`perq-chip${c.assignment_question_id === questionId ? " perq-chip-on" : ""}`}
            >
              Q{c.question_number}
            </Link>
          ))}
        </div>

        <div className="perq-head">
          <div className="perq-head-main">
            <div className="perq-pills">
              <span className="status-pill perq-pill-ink">Q{column.question_number}</span>
              {q.data?.topic ? <span className="pill">{q.data.topic}</span> : null}
              <span className="pill">{column.max_marks} marks</span>
              {isWeakest ? <span className="status-pill perq-pill-clay">Weakest question</span> : null}
            </div>
            {q.data?.question_text ? (
              <h2 className="serif perq-question">{q.data.question_text}</h2>
            ) : (
              <h2 className="serif perq-question">Question {column.question_number}</h2>
            )}
          </div>
          <div className="perq-avg">
            <span className="serif perq-avg-num">
              {average === null ? "—" : average}
              <span className="perq-avg-max">/{column.max_marks}</span>
            </span>
            <span className="perq-avg-label">Class average</span>
          </div>
        </div>

        <div className="perq-grid">
          {/* Distribution */}
          <section className="section-card">
            <div className="section-kicker">Mark distribution</div>
            <h3 className="serif section-title">How marks were spread</h3>
            <p className="diagnosis-muted perq-subhint">Across {distTotal} graded answers</p>
            {distTotal === 0 ? (
              <div className="empty-state">No graded answers for this question yet.</div>
            ) : (
              <>
                <div className="perq-bar" role="img" aria-label="Mark distribution">
                  {distSegments.map((seg) =>
                    counts[seg.bucket] > 0 ? (
                      <span
                        key={seg.bucket}
                        className={`perq-bar-seg perq-seg-${seg.tone}`}
                        style={{ flexGrow: counts[seg.bucket] }}
                      />
                    ) : null,
                  )}
                </div>
                <div className="perq-legend">
                  {distSegments.map((seg) =>
                    counts[seg.bucket] > 0 ? (
                      <span key={seg.bucket} className="perq-legend-item">
                        <span className={`perq-dot perq-seg-${seg.tone}`} />
                        <span className="bj-num">{counts[seg.bucket]}</span> {seg.label}
                      </span>
                    ) : null,
                  )}
                </div>
              </>
            )}

            {/* Per-student breakdown */}
            <div className="perq-students">
              {perStudent
                .slice()
                .sort((a, b) => {
                  const av = a.awarded ?? -1;
                  const bv = b.awarded ?? -1;
                  return av - bv || a.name.localeCompare(b.name);
                })
                .map((s, i) => (
                  <div key={i} className="perq-student-row">
                    <span className="perq-student-name">{s.name}</span>
                    <span className="perq-student-mark">
                      {s.awarded !== null ? (
                        <span className="results-mono">
                          {s.awarded}/{column.max_marks}
                        </span>
                      ) : (
                        <span className="diagnosis-muted">{bucketLabel[s.bucket]}</span>
                      )}
                    </span>
                    {s.answerId ? (
                      <Link href={`/teacher/answers/${s.answerId}/evidence`} className="perq-student-link">
                        View →
                      </Link>
                    ) : (
                      <span />
                    )}
                  </div>
                ))}
            </div>
          </section>

          {/* Mark scheme */}
          <section className="section-card">
            <div className="section-kicker">Mark scheme</div>
            <h3 className="serif section-title">What the answer should contain</h3>
            {q.data?.rubric_notes ? (
              <p className="serif perq-rubric">{q.data.rubric_notes}</p>
            ) : (
              <p className="diagnosis-muted">No mark scheme recorded for this question.</p>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
