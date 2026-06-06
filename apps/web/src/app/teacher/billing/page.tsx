import Link from "next/link";
import { redirect } from "next/navigation";

import { TeacherTopBar } from "../../../components/teacher-top-bar";
import { requireSession } from "../../../lib/auth/require-session";
import { loadTeacherBilling } from "../../../lib/teacher/billing";

const SETTINGS_SECTIONS = [
  "Profile",
  "Plan & billing",
  "Payment methods",
  "Receipts & history",
  "Notifications",
  "Privacy",
  "About",
] as const;

function daysLeft(expiresAt: string | null): number | null {
  if (!expiresAt) return null;
  const ms = Date.parse(expiresAt);
  if (!Number.isFinite(ms)) return null;
  return Math.max(0, Math.ceil((ms - Date.now()) / 86_400_000));
}

export default async function TeacherBillingPage() {
  const { supabase, session } = await requireSession({ allow: ["teacher", "admin"] });

  const teacher = await supabase
    .from("teachers")
    .select("id, full_name")
    .eq("auth_user_id", session.userId)
    .maybeSingle();

  if (teacher.error || !teacher.data?.id) {
    redirect("/login");
  }

  const result = await loadTeacherBilling(teacher.data.id);
  if (result.status === "not_found") {
    redirect("/login");
  }

  const { data } = result;
  const planActive = Boolean(data.active_plan_expires_at);
  const left = daysLeft(data.active_plan_expires_at);
  const renews = data.active_plan_expires_at
    ? new Date(data.active_plan_expires_at).toLocaleDateString(undefined, {
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : null;

  return (
    <div className="page-shell">
      <TeacherTopBar teacherName={teacher.data.full_name} active="settings" />
      <main className="app-content notif-layout">
        <aside className="notif-aside">
          <div className="section-kicker">Settings</div>
          <h1 className="serif notif-title">Settings</h1>
          <div className="set-nav">
            {SETTINGS_SECTIONS.map((label) => (
              <div
                key={label}
                className={`set-nav-item${label === "Plan & billing" ? " set-nav-on" : ""}`}
              >
                {label}
              </div>
            ))}
          </div>
        </aside>

        <section className="set-content">
          <h2 className="serif set-title">Plan &amp; billing</h2>

          {/* Active plan */}
          <div className="section-card set-card">
            <div className="set-card-head">
              <div>
                <div className="section-kicker">Active plan</div>
                <div className="serif set-plan-name">{planActive ? "Teacher plan" : "No active plan"}</div>
              </div>
              {planActive ? (
                <span className="status-pill perq-pill-ink">
                  Active{left !== null ? ` · ${left} day${left === 1 ? "" : "s"} left` : ""}
                </span>
              ) : (
                <span className="status-pill status-held">Inactive</span>
              )}
            </div>
            <div className="set-plan-grid">
              <div className="set-plan-cell">
                <span className="set-plan-label">Status</span>
                <span className="set-plan-value">{planActive ? "Active" : "Inactive"}</span>
              </div>
              <div className="set-plan-cell">
                <span className="set-plan-label">Renews</span>
                <span className="serif set-plan-value">{renews ?? "—"}</span>
              </div>
              <div className="set-plan-cell">
                <span className="set-plan-label">Spendable credits</span>
                <span className="serif set-plan-value bj-num">{data.spendable_balance}</span>
              </div>
            </div>
          </div>

          {/* Credits */}
          <div className="section-card set-card">
            <div className="set-card-head">
              <div>
                <div className="section-kicker">Answer checks</div>
                <div className="serif set-plan-name">Your balance</div>
              </div>
              <Link href="#top-up" className="btn btn-primary btn-sm">
                Top up
              </Link>
            </div>
            <p className="serif diagnosis-stat-num set-balance">{data.spendable_balance}</p>
            <p className="diagnosis-muted">
              Credits available to spend on grading. Each answer checked against the mark scheme uses
              one credit.
            </p>
          </div>

          {/* Top up */}
          <div className="section-card set-card" id="top-up">
            <div className="section-kicker">Buy credits</div>
            <h3 className="serif section-title">Top up your balance</h3>
            <p className="diagnosis-muted">
              Online checkout (bKash / card) is currently in private beta. To add credits now,
              contact us and we&apos;ll top up your account.
            </p>
            <a className="btn btn-ghost" href="mailto:support@bujhchi.app?subject=Top%20up%20credits">
              Contact us to top up →
            </a>
          </div>

          {/* Receipts — honest empty state until the receipts surface is wired */}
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
