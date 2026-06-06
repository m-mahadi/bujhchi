// DEV-ONLY visual preview of the Per-question view. Safe to delete.
import Link from "next/link";

import { TeacherTopBar } from "../../../components/teacher-top-bar";

const columns = ["1", "2", "3", "4", "5"];
const counts = { full: 17, partial: 6, zero: 8, blank: 0, unreadable: 2 };
const distSegments = [
  { bucket: "full", label: "full", tone: "sage", n: counts.full },
  { bucket: "partial", label: "partial", tone: "straw", n: counts.partial },
  { bucket: "zero", label: "no marks", tone: "clay", n: counts.zero },
  { bucket: "unreadable", label: "unreadable", tone: "hair", n: counts.unreadable },
];
const distTotal = distSegments.reduce((s, x) => s + x.n, 0);
const students = [
  { name: "Faiza Akter", awarded: 0, link: true },
  { name: "Zayd Chowdhury", awarded: 1, link: true },
  { name: "Imran Khan", awarded: 2, link: true },
  { name: "Sara Iqbal", awarded: null as number | null, label: "Unreadable", link: false },
  { name: "Nadia Hossain", awarded: 6, link: true },
  { name: "Ayesha Rahman", awarded: 9, link: true },
];
const maxMarks = 9;

export default function PreviewPerQuestionPage() {
  return (
    <div className="page-shell">
      <TeacherTopBar teacherName="Tahmid Hasan" />
      <main className="app-content">
        <nav className="delivery-tabs" aria-label="Delivery views">
          <Link href="#" className="delivery-tab">Class diagnosis</Link>
          <Link href="#" className="delivery-tab">Full results</Link>
          <span className="delivery-tab delivery-tab-active" aria-current="page">Per question</span>
        </nav>

        <div className="results-header">
          <div className="section-kicker">Mechanics — Forces &amp; Motion</div>
          <h1 className="serif results-title">Per question</h1>
        </div>

        <div className="perq-selector">
          {columns.map((c) => (
            <Link key={c} href="#" className={`perq-chip${c === "3" ? " perq-chip-on" : ""}`}>
              Q{c}
            </Link>
          ))}
        </div>

        <div className="perq-head">
          <div className="perq-head-main">
            <div className="perq-pills">
              <span className="status-pill perq-pill-ink">Q3</span>
              <span className="pill">Moments &amp; equilibrium</span>
              <span className="pill">{maxMarks} marks</span>
              <span className="status-pill perq-pill-clay">Weakest question</span>
            </div>
            <h2 className="serif perq-question">
              A 6.0 m beam pivots at A. A 40 N force acts perpendicular to the beam at 0.6 m from A.
              Calculate the moment about A and state its direction.
            </h2>
          </div>
          <div className="perq-avg">
            <span className="serif perq-avg-num">5.2<span className="perq-avg-max">/{maxMarks}</span></span>
            <span className="perq-avg-label">Class average</span>
          </div>
        </div>

        <div className="perq-grid">
          <section className="section-card">
            <div className="section-kicker">Mark distribution</div>
            <h3 className="serif section-title">How marks were spread</h3>
            <p className="diagnosis-muted perq-subhint">Across {distTotal} graded answers</p>
            <div className="perq-bar" role="img" aria-label="Mark distribution">
              {distSegments.map((seg) =>
                seg.n > 0 ? (
                  <span key={seg.bucket} className={`perq-bar-seg perq-seg-${seg.tone}`} style={{ flexGrow: seg.n }} />
                ) : null,
              )}
            </div>
            <div className="perq-legend">
              {distSegments.map((seg) =>
                seg.n > 0 ? (
                  <span key={seg.bucket} className="perq-legend-item">
                    <span className={`perq-dot perq-seg-${seg.tone}`} />
                    <span className="bj-num">{seg.n}</span> {seg.label}
                  </span>
                ) : null,
              )}
            </div>
            <div className="perq-students">
              {students.map((s, i) => (
                <div key={i} className="perq-student-row">
                  <span className="perq-student-name">{s.name}</span>
                  <span className="perq-student-mark">
                    {s.awarded !== null ? (
                      <span className="results-mono">{s.awarded}/{maxMarks}</span>
                    ) : (
                      <span className="diagnosis-muted">{s.label}</span>
                    )}
                  </span>
                  {s.link ? <span className="perq-student-link">View →</span> : <span />}
                </div>
              ))}
            </div>
          </section>

          <section className="section-card">
            <div className="section-kicker">Mark scheme</div>
            <h3 className="serif section-title">What the answer should contain</h3>
            <p className="serif perq-rubric">
              M1 — Recognises moment = F × d about pivot A.{"\n"}
              A1 — Calculates moment = 40 × 0.6 = 24.{"\n"}
              B1 — States unit as N m (or equivalent) with correct sense (clockwise).
            </p>
          </section>
        </div>
      </main>
    </div>
  );
}
