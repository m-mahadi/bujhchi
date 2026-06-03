import { redirect } from "next/navigation";

import { TeacherTopBar } from "../../../components/teacher-top-bar";
import { requireSession } from "../../../lib/auth/require-session";
import { loadTeacherBilling } from "../../../lib/teacher/billing";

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

  return (
    <div className="page-shell">
      <TeacherTopBar teacherName={teacher.data.full_name} />
      <main className="app-content">
        <div className="results-header">
          <div className="section-kicker">Billing</div>
          <h1 className="serif results-title">Credits &amp; plan</h1>
        </div>

        <div className="home-grid">
          <section className="section-card">
            <div className="section-kicker">Credit balance</div>
            <p className="serif diagnosis-stat-num">{data.spendable_balance}</p>
            <p className="diagnosis-muted">Credits available to spend on grading.</p>
          </section>

          <section className="section-card">
            <div className="section-kicker">Plan</div>
            {data.active_plan_expires_at ? (
              <p>
                Active until{" "}
                {new Date(data.active_plan_expires_at).toLocaleDateString()}
              </p>
            ) : (
              <p className="diagnosis-muted">No active plan.</p>
            )}
          </section>
        </div>

        <section className="section-card">
          <div className="section-kicker">Buy credits</div>
          <p className="diagnosis-muted">
            Buying credits is currently in beta. Please contact us to top up your account.
          </p>
          <button type="button" className="btn btn-secondary" disabled>
            Buy credits — currently in beta, please contact us
          </button>
        </section>
      </main>
    </div>
  );
}
