// DEV-ONLY preview of per-student Progress (WebStudentProgress). Safe to delete.
import { TeacherTopBar } from "../../../components/teacher-top-bar";
import { Initials, Pill, SectionHead, Sparkline } from "../mock-ui";

const history = [
  { x: "Apr 5", y: 0.42, label: "17/40", title: "Vectors & Scalars", reason: "Definitions" },
  { x: "Apr 19", y: 0.5, label: "20/40", title: "Kinematics 1D", reason: "Sig figs" },
  { x: "May 3", y: 0.55, label: "22/40", title: "Kinematics 2D", reason: "Vector components" },
  { x: "May 12", y: 0.45, label: "18/40", title: "Newton's laws", reason: "Reaction pairs missed" },
  { x: "May 19", y: 0.78, label: "31/40", title: "Forces & Motion", reason: "Units missing" },
];
const weakRepeats = [
  { topic: "Free-body diagrams", reason: "Missing reaction pairs", times: 3 },
  { topic: "Moments", reason: "Missing units", times: 2 },
  { topic: "Sig figs", reason: "Inconsistent rounding", times: 2 },
];

export default function PreviewStudentProgressPage() {
  return (
    <div className="page-shell">
      <TeacherTopBar teacherName="Tahmid Hasan" />
      <main className="app-content">
        <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 24, fontSize: 12, color: "var(--ink-3)" }}>
          <span>AS Physics&nbsp; / &nbsp;Students&nbsp; / &nbsp;<span style={{ color: "var(--ink)" }}>Nadia Hossain</span></span>
          <div style={{ display: "flex", gap: 8 }}>
            <span className="btn btn-ghost btn-sm">View in Full Results</span>
            <span className="btn btn-ghost btn-sm">Recommend practice</span>
          </div>
        </div>

        <div style={{ display: "flex", gap: 22, alignItems: "center", marginBottom: 32, paddingBottom: 24, borderBottom: "1px solid var(--hairline)" }}>
          <Initials name="Nadia Hossain" size={72} />
          <div style={{ display: "flex", flexDirection: "column", gap: 6, flex: 1 }}>
            <h1 className="serif" style={{ fontSize: 28, fontWeight: 400 }}>Nadia Hossain</h1>
            <div style={{ display: "flex", gap: 12, fontSize: 12, color: "var(--ink-3)" }}>
              <span>AS Physics · Sat 4 PM</span><span>·</span><span>Joined 12 Mar</span><span>·</span><span>5 assignments · 0 missed</span>
            </div>
            <div className="serif" style={{ fontSize: 15, color: "var(--ink-2)", maxWidth: 720, marginTop: 6, lineHeight: 1.45 }}>
              Recurring weak area: free-body diagrams. Strong recovery on the latest assignment — up from 45% to 78% after a noticeable dip on Newton&apos;s laws.
            </div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 4 }}>
            <span className="serif" style={{ fontSize: 36, color: "var(--ink)", fontWeight: 400, lineHeight: 1 }}>54%</span>
            <span style={{ fontSize: 11, color: "var(--ink-3)" }}>Average across batch</span>
          </div>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1.5fr 1fr", gap: 36 }}>
          <section>
            <SectionHead kicker="Trend" title="Across the last 5 assignments in this batch" />
            <div className="section-card" style={{ padding: 22, marginBottom: 24 }}>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 10 }}>
                <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                  <span className="serif" style={{ fontSize: 22, fontWeight: 500 }}>78%</span>
                  <span style={{ fontSize: 11, color: "var(--ink-3)" }}>Latest · Forces &amp; Motion</span>
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 2, alignItems: "flex-end" }}>
                  <span className="serif" style={{ fontSize: 14, color: "var(--sage)" }}>+33 pts</span>
                  <span style={{ fontSize: 11, color: "var(--ink-3)" }}>vs previous</span>
                </div>
              </div>
              <Sparkline data={history} width={540} height={120} tone="accent" />
              <div style={{ display: "flex", justifyContent: "space-between", marginTop: 10, fontFamily: "var(--mono)", fontSize: 10, color: "var(--ink-3)" }}>
                {history.map((h) => <span key={h.x}>{h.x}</span>)}
              </div>
            </div>

            <SectionHead kicker="Assignments" title="Per-assignment record" />
            <div className="section-card" style={{ padding: 0 }}>
              <div style={{ display: "grid", gridTemplateColumns: "1.5fr 0.7fr 0.6fr 1.4fr 0.5fr", padding: "12px 16px", fontSize: 11, letterSpacing: "0.08em", textTransform: "uppercase", color: "var(--ink-3)", fontWeight: 600, borderBottom: "1px solid var(--hairline)", background: "var(--bg-2)" }}>
                <div>Assignment</div><div>Marks</div><div>%</div><div>Top mark-loss reason</div><div style={{ textAlign: "right" }}>Date</div>
              </div>
              {history.slice().reverse().map((h, i) => (
                <div key={h.x} style={{ display: "grid", gridTemplateColumns: "1.5fr 0.7fr 0.6fr 1.4fr 0.5fr", padding: "14px 16px", alignItems: "center", borderBottom: i < history.length - 1 ? "1px solid var(--hairline)" : "none" }}>
                  <div style={{ fontSize: 13, color: "var(--ink)" }}>{h.title}</div>
                  <div style={{ fontFamily: "var(--serif)", fontVariantNumeric: "tabular-nums", fontSize: 14 }}>{h.label}</div>
                  <div style={{ fontFamily: "var(--serif)", fontVariantNumeric: "tabular-nums", fontSize: 14, color: "var(--ink-2)" }}>{Math.round(h.y * 100)}%</div>
                  <div style={{ fontSize: 12, color: "var(--ink-2)" }}>{h.reason}</div>
                  <div style={{ textAlign: "right", fontFamily: "var(--mono)", fontSize: 11, color: "var(--ink-3)" }}>{h.x}</div>
                </div>
              ))}
            </div>
          </section>

          <section style={{ display: "flex", flexDirection: "column", gap: 24 }}>
            <div>
              <SectionHead kicker="Repeated weak areas" title="Recurring across assignments" hint="3+ assignments of evidence" />
              <div className="section-card" style={{ padding: 18 }}>
                {weakRepeats.map((w, i) => (
                  <div key={w.topic} style={{ display: "flex", padding: "10px 0", gap: 12, alignItems: "center", borderBottom: i < weakRepeats.length - 1 ? "1px solid var(--hairline)" : "none" }}>
                    <div style={{ display: "flex", flexDirection: "column", flex: 1, gap: 2 }}>
                      <span className="serif" style={{ fontSize: 14, color: "var(--ink)", fontWeight: 500 }}>{w.topic}</span>
                      <span style={{ fontSize: 11, color: "var(--ink-3)" }}>{w.reason}</span>
                    </div>
                    <Pill tone="clay">{w.times}×</Pill>
                  </div>
                ))}
              </div>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
