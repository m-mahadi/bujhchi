// DEV-ONLY preview index. Links every fabricated-data screen preview.
import Link from "next/link";

const PREVIEWS = [
  { href: "/preview/home", label: "Teacher home", note: "Teacher · populated 'Latest from your batches'" },
  { href: "/preview/diagnosis", label: "Class diagnosis", note: "Teacher · the hero screen" },
  { href: "/preview/drilldown", label: "Weak-point drill-down", note: "Teacher · analysis → students → evidence" },
  { href: "/preview/student-progress", label: "Student progress", note: "Teacher · trend chart + per-assignment record" },
  { href: "/preview/results", label: "Full results", note: "Teacher · per-student grid" },
  { href: "/preview/per-question", label: "Per question", note: "Teacher · distribution + mark scheme" },
  { href: "/preview/batch-progress", label: "Batch progress", note: "Teacher · averages over time" },
  { href: "/preview/notifications", label: "Notifications", note: "Teacher · inbox" },
  { href: "/preview/settings", label: "Settings · Plan & billing", note: "Teacher" },
  { href: "/preview/student-home", label: "Student dashboard", note: "Student · dark theme" },
  { href: "/preview/student-feedback", label: "Student feedback", note: "Student · dark · score ring + per-question" },
];

export default function PreviewIndexPage() {
  return (
    <div className="page-shell">
      <main className="app-content" style={{ maxWidth: 720 }}>
        <div className="results-header">
          <div className="section-kicker">Dev preview</div>
          <h1 className="serif results-title">Screen previews (fake data)</h1>
          <p className="detail-sub">
            These render the real page components with fabricated data and no auth — purely to
            eyeball the look. Not linked from the app; delete the <code>/preview</code> folder anytime.
          </p>
        </div>
        <section className="section-card">
          <div className="home-list">
            {PREVIEWS.map((p) => (
              <Link key={p.href} href={p.href} className="list-row list-row-link">
                <div className="batch-row-copy">
                  <span className="batch-row-name batch-row-name-active">{p.label}</span>
                  <span className="batch-row-meta">{p.note}</span>
                </div>
                <span className="batch-row-chevron" aria-hidden="true">›</span>
              </Link>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
