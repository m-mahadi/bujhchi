// DEV-ONLY preview of the populated Teacher Home (WebHome). Safe to delete.
import { TeacherTopBar } from "../../../components/teacher-top-bar";
import { FrequencyBar, MarkBadge, SectionHead } from "../mock-ui";

const batches = [
  { name: "AS Physics", sub: "Sat 4 PM · 38 students", active: true, dot: "clay" },
  { name: "A2 Physics", sub: "Sun 6 PM · 24 students", active: false, dot: "straw" },
  { name: "O-Level Physics", sub: "Fri 3 PM · 41 students", active: false, dot: null },
  { name: "Revision Group", sub: "12 students", active: false, dot: null },
];
const diagnoses = [
  { batch: "AS Physics · Sat 4 PM", title: "Mechanics — Forces & Motion", when: "Processed 2 hrs ago", avg: "26", max: "40", pct: 65, submitted: "31/38", tone: "clay", insight: "Many lost marks on units and reaction pairs, even where the method was right." },
  { batch: "O-Level Physics · Fri 3 PM", title: "Thermal Physics — Heat Transfer", when: "Processed yesterday", avg: "18", max: "30", pct: 60, submitted: "39/41", tone: "straw", insight: "Conduction explanations strong; convection often missing the density argument." },
  { batch: "Revision Group", title: "Past Paper 2023 Oct/Nov · P2", when: "Processed 3 days ago", avg: "42", max: "60", pct: 70, submitted: "11/12", tone: "sage", insight: "Solid across mechanics; quantum questions left blank by half the group." },
];
const weakAreas = [
  { topic: "Moments & equilibrium", cnt: 23 },
  { topic: "Free-body diagrams", cnt: 17 },
  { topic: "Sig figs in final answer", cnt: 12 },
  { topic: "Vector direction", cnt: 9 },
];

export default function PreviewHomePage() {
  return (
    <div className="page-shell">
      <TeacherTopBar teacherName="Tahmid Hasan" active="home" />
      <div style={{ display: "grid", gridTemplateColumns: "228px 1fr", minHeight: "calc(100vh - 56px)" }}>
        <aside style={{ padding: "22px 18px", background: "var(--bg-2)", borderRight: "1px solid var(--hairline)" }}>
          <div style={{ fontSize: 11, letterSpacing: "0.14em", textTransform: "uppercase", color: "var(--ink-3)", marginBottom: 10, fontWeight: 600 }}>Your batches</div>
          {batches.map((b) => (
            <div key={b.name} style={{ display: "flex", padding: "10px", borderRadius: 8, gap: 10, marginBottom: 4, background: b.active ? "var(--surface)" : "transparent", border: b.active ? "1px solid var(--hairline)" : "1px solid transparent" }}>
              <div style={{ display: "flex", flexDirection: "column", gap: 2, flex: 1 }}>
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <span style={{ fontSize: 13, color: "var(--ink)", fontWeight: b.active ? 500 : 400 }}>{b.name}</span>
                  {b.dot ? <span style={{ width: 7, height: 7, borderRadius: 999, background: `var(--${b.dot})` }} /> : null}
                </div>
                <span style={{ fontSize: 11, color: "var(--ink-3)" }}>{b.sub}</span>
              </div>
            </div>
          ))}
          <div style={{ marginTop: 32, fontSize: 11, letterSpacing: "0.14em", textTransform: "uppercase", color: "var(--ink-3)", marginBottom: 10, fontWeight: 600 }}>Plan</div>
          <div className="section-card" style={{ padding: 14 }}>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
              <span style={{ fontSize: 12, color: "var(--ink-3)" }}>Checks remaining</span>
              <span style={{ fontFamily: "var(--serif)", fontVariantNumeric: "tabular-nums", fontSize: 18 }}>312</span>
            </div>
            <div style={{ height: 8, borderRadius: 999, background: "var(--surface-2)", overflow: "hidden" }}>
              <div style={{ width: "62%", height: "100%", background: "var(--accent)" }} />
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", marginTop: 10, fontSize: 11, color: "var(--ink-3)" }}>
              <span>500 monthly · 188 used</span>
              <span>19 days left</span>
            </div>
          </div>
        </aside>

        <main style={{ padding: "28px 36px" }}>
          {/* Held banner */}
          <div style={{ display: "flex", padding: "14px 18px", borderRadius: 10, background: "var(--straw-soft)", border: "1px solid var(--straw)", gap: 14, marginBottom: 24, alignItems: "center" }}>
            <span style={{ width: 8, height: 8, borderRadius: 999, background: "var(--straw)" }} />
            <div style={{ display: "flex", flexDirection: "column", flex: 1, gap: 2 }}>
              <div style={{ fontSize: 13, color: "var(--ink)", fontWeight: 500 }}>A2 Physics — “Capacitance” is held. Needs 42 more checks to process.</div>
              <div style={{ fontSize: 12, color: "var(--ink-3)" }}>Students see <span style={{ fontFamily: "var(--mono)" }}>Awaiting teacher processing</span>. Resolve to release results.</div>
            </div>
            <span className="btn btn-ghost btn-sm">Top up</span>
            <span className="btn btn-primary btn-sm">Process now</span>
          </div>

          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginBottom: 22 }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <div style={{ fontSize: 12, color: "var(--ink-3)" }}>Tuesday, 19 May</div>
              <h1 className="serif" style={{ fontSize: 28, fontWeight: 400 }}>Good morning, Tahmid.</h1>
              <div style={{ fontSize: 14, color: "var(--ink-2)", maxWidth: 540 }}>Three batches have new results to read. <span style={{ color: "var(--ink)" }}>AS Physics Mechanics</span> is ready first.</div>
            </div>
            <span className="btn btn-primary btn-sm">+ New assignment</span>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr", gap: 24 }}>
            <div className="section-card" style={{ padding: 22 }}>
              <SectionHead kicker="Class Diagnosis" title="Latest from your batches" hint="Three reports ready to read" />
              {diagnoses.map((r) => (
                <div key={r.title} style={{ display: "flex", padding: "16px 0", gap: 18, alignItems: "flex-start", borderBottom: "1px solid var(--hairline)" }}>
                  <MarkBadge value={r.avg} max={r.max} tone={r.tone} size={56} />
                  <div style={{ display: "flex", flexDirection: "column", flex: 1, gap: 6 }}>
                    <div style={{ display: "flex", gap: 10, alignItems: "baseline" }}>
                      <span style={{ fontSize: 14, color: "var(--ink)", fontWeight: 500 }}>{r.title}</span>
                      <span style={{ fontSize: 11, color: "var(--ink-3)" }}>{r.batch}</span>
                    </div>
                    <div className="serif" style={{ fontSize: 14, color: "var(--ink-2)", maxWidth: 460, lineHeight: 1.4 }}>{r.insight}</div>
                    <div style={{ display: "flex", gap: 14, fontSize: 11, color: "var(--ink-3)", marginTop: 2 }}>
                      <span>{r.when}</span><span>·</span><span>{r.submitted} submitted</span><span>·</span><span>{r.pct}%</span>
                    </div>
                  </div>
                  <span className="btn btn-ghost btn-sm">Read →</span>
                </div>
              ))}
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
              <div className="section-card" style={{ padding: 22 }}>
                <SectionHead kicker="Across your batches" title="Repeated weak areas" hint="From the last 4 weeks" />
                {weakAreas.map((w, i) => (
                  <div key={w.topic} style={{ display: "flex", padding: "10px 0", gap: 12, alignItems: "center", borderBottom: i < weakAreas.length - 1 ? "1px solid var(--hairline)" : "none" }}>
                    <div style={{ flex: 1, fontSize: 13, color: "var(--ink-2)" }}>{w.topic}</div>
                    <FrequencyBar count={w.cnt} total={30} tone="clay" width={86} />
                    <span style={{ fontFamily: "var(--serif)", fontVariantNumeric: "tabular-nums", fontSize: 14, color: "var(--ink)", minWidth: 22, textAlign: "right" }}>{w.cnt}</span>
                  </div>
                ))}
              </div>

              <div className="section-card" style={{ padding: 22 }}>
                <SectionHead kicker="Coming up" title="Open assignments" />
                {[
                  { t: "Electric circuits — KVL practice", b: "AS Physics · Sun · 2 days", n: "Manage" },
                  { t: "Capacitance — held", b: "A2 Physics · Closed Mon", n: "Process" },
                ].map((a, i) => (
                  <div key={a.t} style={{ display: "flex", padding: "10px 0", gap: 12, alignItems: "center", borderBottom: i < 1 ? "1px solid var(--hairline)" : "none" }}>
                    <div style={{ display: "flex", flexDirection: "column", flex: 1, gap: 2 }}>
                      <span style={{ fontSize: 13, color: "var(--ink)" }}>{a.t}</span>
                      <span style={{ fontSize: 11, color: "var(--ink-3)" }}>{a.b}</span>
                    </div>
                    <span style={{ fontSize: 12, color: "var(--accent)" }}>{a.n} →</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
