// DEV-ONLY preview of Student Feedback (StudentWebFeedback, dark). Safe to delete.
import { Logo } from "../../../components/logo";
import { AnswerPhoto, MarkBadge, Pill, Ring, SectionHead } from "../mock-ui";

const questions = [
  { n: "Q1", t: "Kinematics", m: "6/6", tone: "sage", on: false },
  { n: "Q2", t: "Newton's laws", m: "8/8", tone: "sage", on: false },
  { n: "Q3", t: "Moments", m: "5/9", tone: "clay", on: true },
  { n: "Q4", t: "Work · Energy", m: "7/9", tone: "straw", on: false },
  { n: "Q5", t: "Momentum", m: "5/8", tone: "straw", on: false },
];
const subparts = [
  { l: "Identifies pivot and perpendicular distance", m: "1/1", tone: "sage" },
  { l: "Calculates moment as F × d correctly", m: "1/1", tone: "sage" },
  { l: "States final answer with unit (N m)", m: "0/1", tone: "clay", note: "You wrote 24 with no unit." },
];

export default function PreviewStudentFeedbackPage() {
  return (
    <div className="page-shell bj-dark">
      <header className="app-topbar student-topbar">
        <Logo size={17} />
        <div className="app-topbar-end">
          <span className="app-topbar-name">Nadia Hossain</span>
          <span className="link-button">Sign out</span>
        </div>
      </header>

      <main className="app-content">
        <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 22, fontSize: 13, color: "var(--ink-3)" }}>
          <span>My work&nbsp; / &nbsp;Mechanics — Forces &amp; Motion&nbsp; / &nbsp;<span style={{ color: "var(--ink)" }}>Feedback</span></span>
          <div style={{ display: "flex", gap: 14, alignItems: "center" }}>
            <span>Released 2 hours ago</span>
            <Pill tone="ghost">Mr. Tahmid · AS Physics</Pill>
          </div>
        </div>

        <div style={{ display: "flex", gap: 28, alignItems: "center", marginBottom: 36, paddingBottom: 28, borderBottom: "1px solid var(--hairline)" }}>
          <Ring
            value={31}
            max={40}
            size={120}
            thickness={6}
            tone="sage"
            label={<span><span style={{ fontFamily: "var(--serif)", fontVariantNumeric: "tabular-nums", fontSize: 32 }}>31</span><span style={{ fontSize: 14, color: "var(--ink-3)" }}>/40</span></span>}
            sub="78% · Strong"
          />
          <div style={{ display: "flex", flexDirection: "column", flex: 1, gap: 8 }}>
            <h1 className="serif" style={{ fontSize: 28, fontWeight: 400 }}>Mechanics — Forces &amp; Motion</h1>
            <div className="serif" style={{ fontSize: 16, color: "var(--ink-2)", lineHeight: 1.5, maxWidth: 640 }}>
              Strong work overall. You got the methods right on every question. The marks you lost were on final-answer details — units, mostly. Fix that habit and the next paper looks very different.
            </div>
            <div style={{ display: "flex", gap: 14, fontSize: 12, color: "var(--ink-3)", marginTop: 6 }}>
              <span><span style={{ color: "var(--sage)" }}>3</span> answers full marks</span><span>·</span>
              <span><span style={{ color: "var(--straw)" }}>2</span> partial</span><span>·</span>
              <span><span style={{ color: "var(--ink-2)" }}>5/5</span> submitted</span>
            </div>
          </div>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "260px 1fr", gap: 32 }}>
          <aside>
            <SectionHead kicker="Your answers" title="By question" />
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {questions.map((q) => (
                <div key={q.n} style={{ display: "flex", padding: "12px 14px", gap: 10, alignItems: "center", borderRadius: 8, background: q.on ? "var(--surface)" : "transparent", border: q.on ? "1px solid var(--hairline-strong)" : "1px solid transparent" }}>
                  <span style={{ fontFamily: "var(--mono)", fontSize: 12, color: "var(--ink-3)" }}>{q.n}</span>
                  <span style={{ flex: 1, fontSize: 13, color: q.on ? "var(--ink)" : "var(--ink-2)", fontWeight: q.on ? 500 : 400 }}>{q.t}</span>
                  <span style={{ fontFamily: "var(--serif)", fontVariantNumeric: "tabular-nums", fontSize: 13, color: `var(--${q.tone})` }}>{q.m}</span>
                </div>
              ))}
            </div>
          </aside>

          <section>
            <div style={{ display: "flex", gap: 12, marginBottom: 14 }}>
              <Pill tone="ghost">Q3 · Moments</Pill>
              <Pill tone="clay">2 marks lost</Pill>
            </div>
            <h2 className="serif" style={{ fontSize: 20, fontWeight: 500, lineHeight: 1.4, marginBottom: 24, maxWidth: 640 }}>Calculate the moment about pivot A.</h2>

            <div style={{ display: "grid", gridTemplateColumns: "260px 1fr", gap: 24 }}>
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <span style={{ fontSize: 11, letterSpacing: "0.12em", textTransform: "uppercase", color: "var(--ink-3)", fontWeight: 600 }}>Your answer</span>
                <AnswerPhoto label="IMG_4128" w={260} h={280} />
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
                <div style={{ display: "flex", gap: 16, alignItems: "center" }}>
                  <MarkBadge value={2} max={3} tone="clay" size={64} />
                  <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                    <div className="serif" style={{ fontSize: 16, fontWeight: 500 }}>2 of 3 marks</div>
                    <div style={{ fontSize: 12, color: "var(--ink-3)" }}>Method right · final unit missing</div>
                  </div>
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  <span style={{ fontSize: 11, letterSpacing: "0.12em", textTransform: "uppercase", color: "var(--ink-3)", fontWeight: 600 }}>How marks were awarded</span>
                  {subparts.map((r) => (
                    <div key={r.l} style={{ display: "flex", gap: 12, padding: "10px 12px", border: "1px solid var(--hairline)", borderRadius: 8 }}>
                      <span style={{ width: 8, height: 8, borderRadius: 999, marginTop: 5, background: `var(--${r.tone})` }} />
                      <div style={{ display: "flex", flexDirection: "column", flex: 1, gap: 2 }}>
                        <span style={{ fontSize: 13, color: "var(--ink-2)" }}>{r.l}</span>
                        {r.note ? <span style={{ fontSize: 11, color: "var(--clay)" }}>{r.note}</span> : null}
                      </div>
                      <span style={{ fontFamily: "var(--serif)", fontVariantNumeric: "tabular-nums", fontSize: 13, color: r.tone === "clay" ? "var(--clay)" : "var(--sage)" }}>{r.m}</span>
                    </div>
                  ))}
                </div>
                <div style={{ padding: 16, borderRadius: 10, background: "var(--surface)", borderLeft: "2px solid var(--accent)" }}>
                  <div style={{ fontSize: 11, letterSpacing: "0.12em", textTransform: "uppercase", color: "var(--accent)", fontWeight: 600, marginBottom: 6 }}>Where you can improve</div>
                  <div className="serif" style={{ fontSize: 14, color: "var(--ink)", lineHeight: 1.55 }}>
                    Your method and calculation are correct — the moment about A is 24. The mark scheme requires the unit (N m) for the final answer. Make this a habit: every torque, force, or momentum value carries a unit until the very last line.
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
