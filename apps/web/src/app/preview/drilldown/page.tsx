// DEV-ONLY preview of the weak-point Drill-down (WebDrilldown). Safe to delete.
import { TeacherTopBar } from "../../../components/teacher-top-bar";
import { AnswerPhoto, FrequencyBar, Initials, MarkBadge, Pill, SectionHead } from "../mock-ui";

const affected = [
  { name: "Zayd Chowdhury", qs: "Q3, Q5", note: "Method right, no units in 3 final answers.", on: true },
  { name: "Tahsin Karim", qs: "Q5", note: "Magnitude correct. Forgot N m on torque." },
  { name: "Rafiq Ahmed", qs: "Q3, Q5", note: "Units present elsewhere, dropped under time pressure." },
  { name: "Maya Begum", qs: "Q5", note: "Wrote 'kg m/s' as 'kg·m'." },
  { name: "Nadia Hossain", qs: "Q3", note: "All steps shown. Missing unit on final torque." },
  { name: "Lubna Akhtar", qs: "Q3, Q5", note: "Three answers numeric only." },
  { name: "Reza Mahmud", qs: "Q5", note: "Wrote 'Nm/s' for force." },
];
const subparts = [
  { l: "Identifies pivot and perpendicular distance", m: "1/1", tone: "sage" },
  { l: "Calculates moment as F × d correctly", m: "1/1", tone: "sage" },
  { l: "States final answer with unit (N m)", m: "0/1", tone: "clay", note: "Wrote 24 with no unit." },
];

export default function PreviewDrilldownPage() {
  return (
    <div className="page-shell">
      <TeacherTopBar teacherName="Tahmid Hasan" />
      <main className="app-content">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 22, fontSize: 12, color: "var(--ink-3)" }}>
          <span>AS Physics&nbsp; / &nbsp;Mechanics — Forces &amp; Motion&nbsp; / &nbsp;Weak point&nbsp; / &nbsp;<span style={{ color: "var(--ink)" }}>Missing units</span></span>
          <span className="btn btn-ghost btn-sm">← Back to diagnosis</span>
        </div>

        <div style={{ display: "flex", gap: 22, marginBottom: 28, alignItems: "flex-end" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 8, flex: 1 }}>
            <div style={{ display: "flex", gap: 8 }}>
              <Pill tone="ink">Moments &amp; equilibrium</Pill>
              <Pill tone="clay">14 of 31 students</Pill>
              <Pill tone="ghost">Q3 · Q5</Pill>
            </div>
            <h1 className="serif" style={{ fontSize: 32, fontWeight: 400 }}>Missing units in the final answer</h1>
            <div className="serif" style={{ fontSize: 15, color: "var(--ink-2)", maxWidth: 740, lineHeight: 1.45 }}>
              Most had the correct calculation method and showed clean working. The marks were lost on the last step — writing the value without its unit. Pattern is concentrated in torque (Q3) and momentum (Q5).
            </div>
          </div>
          <FrequencyBar count={14} total={31} tone="clay" width={180} />
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "320px 1fr", gap: 36 }}>
          <section>
            <SectionHead kicker="Affected students" title="14 students" hint="Selected: Zayd Chowdhury" />
            <div style={{ border: "1px solid var(--hairline)", borderRadius: 10, overflow: "hidden", background: "var(--surface)" }}>
              {affected.map((s, i) => (
                <div key={s.name} style={{ display: "flex", padding: "12px 14px", gap: 12, background: s.on ? "var(--accent-soft)" : "transparent", borderBottom: i < affected.length - 1 ? "1px solid var(--hairline)" : "none", borderLeft: s.on ? "2px solid var(--accent)" : "2px solid transparent" }}>
                  <Initials name={s.name} size={28} tone={s.on ? "accent" : "ink"} />
                  <div style={{ display: "flex", flexDirection: "column", flex: 1, gap: 2 }}>
                    <div style={{ display: "flex", justifyContent: "space-between" }}>
                      <span style={{ fontSize: 13, color: "var(--ink)", fontWeight: s.on ? 500 : 400 }}>{s.name}</span>
                      <span style={{ fontFamily: "var(--mono)", fontSize: 11, color: "var(--ink-3)" }}>{s.qs}</span>
                    </div>
                    <span style={{ fontSize: 11, color: "var(--ink-3)", lineHeight: 1.35 }}>{s.note}</span>
                  </div>
                </div>
              ))}
              <div style={{ display: "flex", padding: "10px 14px", justifyContent: "center", background: "var(--bg-2)", fontSize: 11, color: "var(--ink-3)" }}>+ 7 more affected students</div>
            </div>
          </section>

          <section>
            <SectionHead kicker="Evidence" title="Zayd Chowdhury · Q3(b)" hint="Calculate the moment about pivot A" />
            <div className="section-card" style={{ padding: 22 }}>
              <div style={{ display: "grid", gridTemplateColumns: "260px 1fr", gap: 22 }}>
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  <AnswerPhoto label="ANSWER · IMG_4128" w={260} h={300} />
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "var(--ink-3)" }}>
                    <span style={{ fontFamily: "var(--mono)" }}>submitted 11:38 AM</span>
                    <span style={{ textDecoration: "underline" }}>Open full</span>
                  </div>
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                  <div style={{ display: "flex", gap: 18, alignItems: "center", paddingBottom: 14, borderBottom: "1px solid var(--hairline)" }}>
                    <MarkBadge value={2} max={3} tone="clay" size={64} />
                    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                      <div className="serif" style={{ fontSize: 18, fontWeight: 500 }}>2 of 3 marks</div>
                      <div style={{ fontSize: 12, color: "var(--ink-3)" }}>1 mark lost · final-answer unit missing</div>
                    </div>
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                    <div style={{ fontSize: 11, letterSpacing: "0.12em", textTransform: "uppercase", color: "var(--ink-3)", fontWeight: 600 }}>Subpart breakdown</div>
                    {subparts.map((r) => (
                      <div key={r.l} style={{ display: "flex", gap: 12, padding: "8px 12px", border: "1px solid var(--hairline)", borderRadius: 8, background: "var(--surface)" }}>
                        <span style={{ width: 8, height: 8, borderRadius: 999, marginTop: 5, background: `var(--${r.tone})` }} />
                        <div style={{ display: "flex", flexDirection: "column", flex: 1, gap: 2 }}>
                          <span style={{ fontSize: 13, color: "var(--ink)" }}>{r.l}</span>
                          {r.note ? <span style={{ fontSize: 11, color: "var(--ink-3)" }}>{r.note}</span> : null}
                        </div>
                        <span style={{ fontFamily: "var(--serif)", fontVariantNumeric: "tabular-nums", fontSize: 14, color: r.tone === "clay" ? "var(--clay)" : "var(--sage)" }}>{r.m}</span>
                      </div>
                    ))}
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 6, padding: 14, background: "var(--bg-2)", borderRadius: 8, borderLeft: "2px solid var(--accent)" }}>
                    <div style={{ fontSize: 11, letterSpacing: "0.12em", textTransform: "uppercase", color: "var(--ink-3)", fontWeight: 600 }}>Feedback shown to student</div>
                    <div className="serif" style={{ fontSize: 14, color: "var(--ink)", lineHeight: 1.5 }}>
                      Your method and calculation are correct — the moment about A is 24. The mark scheme requires the unit (N m) for the final answer. Make this a habit: every torque, force, or momentum value carries a unit until the very last line.
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
