// DEV-ONLY visual preview of Batch progress. Safe to delete.
import Link from "next/link";

import { TeacherTopBar } from "../../../components/teacher-top-bar";

const trend = [
  { title: "Vectors & Scalars", date: "Apr 5", percent: 60, submitted: 30 },
  { title: "Kinematics 1D", date: "Apr 19", percent: 67, submitted: 35 },
  { title: "Kinematics 2D", date: "May 3", percent: 62, submitted: 34 },
  { title: "Newton's laws", date: "May 12", percent: 45, submitted: 33 },
  { title: "Forces & Motion", date: "May 19", percent: 78, submitted: 31 },
];

export default function PreviewBatchProgressPage() {
  const graded = trend.filter((d) => d.percent !== null);
  const batchAverage = Math.round(graded.reduce((s, d) => s + d.percent, 0) / graded.length);
  return (
    <div className="page-shell">
      <TeacherTopBar teacherName="Tahmid Hasan" />
      <main className="app-content">
        <div className="detail-breadcrumb">
          <Link href="#">← AS Physics · Sat 4 PM</Link>
        </div>

        <header className="detail-header detail-header-row bprog-head">
          <div>
            <span className="pill">CIE 9702 · AS Physics</span>
            <h1 className="serif detail-title bprog-title">AS Physics · Sat 4 PM</h1>
            <p className="detail-sub">Class average across delivered assignments, over time.</p>
          </div>
          <div className="bprog-stats">
            <div className="bprog-stat">
              <span className="serif bprog-stat-num">38</span>
              <span className="bprog-stat-label">Students</span>
            </div>
            <div className="bprog-stat">
              <span className="serif bprog-stat-num">{graded.length}</span>
              <span className="bprog-stat-label">Graded</span>
            </div>
            <div className="bprog-stat">
              <span className="serif bprog-stat-num">{batchAverage}%</span>
              <span className="bprog-stat-label">Batch average</span>
            </div>
          </div>
        </header>

        <section className="section-card">
          <div className="section-kicker">Trend</div>
          <h2 className="serif section-title">Assignment averages over time</h2>
          <div className="bprog-trend" role="img" aria-label="Assignment averages over time">
            {trend.map((d) => (
              <div key={d.title} className="bprog-trend-col">
                <div className="bprog-trend-track">
                  <div className="bprog-trend-fill" style={{ height: `${Math.max(4, d.percent)}%` }} />
                </div>
                <span className="bprog-trend-val">{d.percent}%</span>
                <span className="bprog-trend-date">{d.date}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="section-card">
          <div className="section-kicker">Assignments</div>
          <h2 className="serif section-title">Every delivery to this batch</h2>
          <div className="bprog-list">
            {trend
              .slice()
              .reverse()
              .map((d) => (
                <Link key={d.title} href="#" className="bprog-row">
                  <div className="bprog-row-copy">
                    <span className="bprog-row-title">{d.title}</span>
                    <span className="bprog-row-meta">{d.date} · {d.submitted} submitted</span>
                  </div>
                  <div className="bprog-row-bar">
                    <div className="bprog-row-bar-track">
                      <div className="bprog-row-bar-fill" style={{ width: `${d.percent}%` }} />
                    </div>
                    <span className="results-mono bprog-row-pct">{d.percent}%</span>
                  </div>
                </Link>
              ))}
          </div>
        </section>
      </main>
    </div>
  );
}
