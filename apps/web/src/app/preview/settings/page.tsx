// DEV-ONLY visual preview of Settings · Plan & billing. Safe to delete.
import Link from "next/link";

import { TeacherTopBar } from "../../../components/teacher-top-bar";

const SETTINGS_SECTIONS = [
  "Profile",
  "Plan & billing",
  "Payment methods",
  "Receipts & history",
  "Notifications",
  "Privacy",
  "About",
];

export default function PreviewSettingsPage() {
  const spendable = 312;
  return (
    <div className="page-shell">
      <TeacherTopBar teacherName="Tahmid Hasan" active="settings" />
      <main className="app-content notif-layout">
        <aside className="notif-aside">
          <div className="section-kicker">Settings</div>
          <h1 className="serif notif-title">Settings</h1>
          <div className="set-nav">
            {SETTINGS_SECTIONS.map((label) => (
              <div key={label} className={`set-nav-item${label === "Plan & billing" ? " set-nav-on" : ""}`}>
                {label}
              </div>
            ))}
          </div>
        </aside>

        <section className="set-content">
          <h2 className="serif set-title">Plan &amp; billing</h2>

          <div className="section-card set-card">
            <div className="set-card-head">
              <div>
                <div className="section-kicker">Active plan</div>
                <div className="serif set-plan-name">Teacher plan</div>
              </div>
              <span className="status-pill perq-pill-ink">Active · 19 days left</span>
            </div>
            <div className="set-plan-grid">
              <div className="set-plan-cell">
                <span className="set-plan-label">Status</span>
                <span className="set-plan-value">Active</span>
              </div>
              <div className="set-plan-cell">
                <span className="set-plan-label">Renews</span>
                <span className="serif set-plan-value">20 Jun, 2026</span>
              </div>
              <div className="set-plan-cell">
                <span className="set-plan-label">Spendable credits</span>
                <span className="serif set-plan-value bj-num">{spendable}</span>
              </div>
            </div>
          </div>

          <div className="section-card set-card">
            <div className="set-card-head">
              <div>
                <div className="section-kicker">Answer checks</div>
                <div className="serif set-plan-name">Your balance</div>
              </div>
              <Link href="#top-up" className="btn btn-primary btn-sm">Top up</Link>
            </div>
            <p className="serif diagnosis-stat-num set-balance">{spendable}</p>
            <p className="diagnosis-muted">
              Credits available to spend on grading. Each answer checked against the mark scheme uses
              one credit.
            </p>
          </div>

          <div className="section-card set-card" id="top-up">
            <div className="section-kicker">Buy credits</div>
            <h3 className="serif section-title">Top up your balance</h3>
            <p className="diagnosis-muted">
              Online checkout (bKash / card) is currently in private beta. To add credits now,
              contact us and we&apos;ll top up your account.
            </p>
            <a className="btn btn-ghost" href="#">Contact us to top up →</a>
          </div>

          <div className="section-card set-card">
            <div className="section-kicker">Recent</div>
            <h3 className="serif section-title">Receipts</h3>
            <div className="empty-state">
              Your payment receipts will appear here once online checkout is enabled for your account.
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
