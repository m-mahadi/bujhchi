// Bujhchi — Student web screens
// Dark surface · same system · focused study atmosphere.

// Student top bar
const StudentTopBar = ({ name = "Nadia Hossain", papers = 0 }) => (
  <div className="bj-row" style={{
    height: 56, padding: "0 28px", background: "var(--surface)",
    borderBottom: "1px solid var(--hairline)", justifyContent: "space-between",
  }}>
    <div className="bj-row" style={{ gap: 28 }}>
      <Logo size={17} color="var(--ink)" />
      <nav className="bj-row" style={{ gap: 22, fontSize: 13, color: "var(--ink-2)" }}>
        <span style={{ color: "var(--ink)", fontWeight: 500 }}>My work</span>
        <span>Practice papers</span>
        <span>Library</span>
      </nav>
    </div>
    <div className="bj-row" style={{ gap: 18, fontSize: 12, color: "var(--ink-3)" }}>
      {papers > 0 && (
        <div className="bj-row" style={{ gap: 6 }}>
          <span className="bj-mono" style={{ color: "var(--accent)" }}>{papers}</span>
          <span>papers left</span>
        </div>
      )}
      <div className="bj-row" style={{ gap: 8, paddingLeft: 18, borderLeft: "1px solid var(--hairline)" }}>
        <Initials name={name} size={26} />
        <span style={{ fontSize: 13, color: "var(--ink-2)" }}>{name}</span>
      </div>
    </div>
  </div>
);

// ── Student Home — assignments dashboard ─────────────────────────
function StudentWebHome() {
  return (
    <div className="bj bj-dark" style={{ width: 1320, height: 820, display: "flex", flexDirection: "column" }}>
      <StudentTopBar />
      <main style={{ flex: 1, padding: "32px 56px 40px", overflow: "hidden" }}>
        <div className="bj-row" style={{ justifyContent: "space-between", marginBottom: 32 }}>
          <div className="bj-col" style={{ gap: 8 }}>
            <span style={{ fontSize: 12, color: "var(--ink-3)" }}>Tuesday, 19 May</span>
            <h1 className="bj-serif" style={{ fontSize: 32, fontWeight: 400, letterSpacing: -0.01 }}>
              One new assignment due Sunday.
            </h1>
            <div className="bj-serif" style={{ fontSize: 14, color: "var(--ink-2)", maxWidth: 600, lineHeight: 1.5 }}>
              You also have new feedback ready on Mechanics. Two of your answers came back marked — see what you got, and what you missed.
            </div>
          </div>
        </div>

        {/* Active assignment hero */}
        <div className="bj-row" style={{
          padding: 28, gap: 28,
          background: "var(--surface)", border: "1px solid var(--hairline)",
          borderRadius: 14, marginBottom: 32, alignItems: "center",
        }}>
          <div style={{
            width: 72, height: 92, borderRadius: 6,
            background: "var(--bg-2)", border: "1px solid var(--hairline)",
            display: "grid", placeItems: "center", flexShrink: 0,
            fontFamily: "var(--mono)", fontSize: 11, color: "var(--ink-3)",
          }}>5Q</div>
          <div className="bj-col" style={{ flex: 1, gap: 6 }}>
            <Pill tone="ghost">Mr. Tahmid · AS Physics</Pill>
            <h2 className="bj-serif" style={{ fontSize: 24, fontWeight: 500 }}>Electric circuits — KVL practice</h2>
            <div className="bj-row" style={{ gap: 14, fontSize: 12, color: "var(--ink-3)" }}>
              <span>5 questions · 40 marks · handwritten upload</span>
              <span>·</span>
              <span style={{ color: "var(--accent)" }}>2 days left</span>
            </div>
          </div>
          <div className="bj-col" style={{ alignItems: "flex-end", gap: 8 }}>
            <span style={{ fontSize: 11, color: "var(--ink-3)" }}>0 of 5 answered</span>
            <ScoreBar value={0} max={5} tone="accent" width={120} height={4} />
            <Btn kind="accent" size="md" style={{ background: "var(--accent)", color: "var(--bg)", borderColor: "var(--accent)" }}>
              Start →
            </Btn>
          </div>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1.5fr 1fr", gap: 32 }}>
          {/* Recent feedback */}
          <section>
            <SectionHead kicker="Feedback ready" title="Last week's work" />
            <div className="bj-col" style={{ gap: 14 }}>
              {[
                { t: "Mechanics — Forces & Motion", batch: "AS Physics",   marks: "31/40", pct: 78, tone: "sage", w: "1 weak area" },
                { t: "Newton's laws",                batch: "AS Physics",   marks: "18/40", pct: 45, tone: "clay", w: "2 weak areas" },
                { t: "Kinematics 2D",                batch: "AS Physics",   marks: "22/40", pct: 55, tone: "straw", w: "1 weak area" },
              ].map((r, i) => (
                <div key={i} className="bj-row" style={{
                  padding: 18, gap: 16,
                  background: "var(--surface)", border: "1px solid var(--hairline)",
                  borderRadius: 12,
                }}>
                  <MarkBadge value={r.marks.split("/")[0]} max={r.marks.split("/")[1]} tone={r.tone} size={56} />
                  <div className="bj-col" style={{ flex: 1, gap: 4 }}>
                    <span style={{ fontSize: 11, color: "var(--ink-3)" }}>{r.batch}</span>
                    <span className="bj-serif" style={{ fontSize: 16, fontWeight: 500 }}>{r.t}</span>
                    <div className="bj-row" style={{ gap: 10, fontSize: 11, color: "var(--ink-3)" }}>
                      <span className="bj-num">{r.pct}%</span>
                      <span>·</span>
                      <span>{r.w}</span>
                    </div>
                  </div>
                  <Btn kind="ghost" size="sm" style={{ borderColor: "var(--hairline-strong)" }}>Read feedback</Btn>
                </div>
              ))}
            </div>
          </section>

          {/* Right rail */}
          <section className="bj-col" style={{ gap: 24 }}>
            {/* Practice — coming soon (July state) */}
            <div style={{
              padding: 22, borderRadius: 14, position: "relative",
              background: "linear-gradient(135deg, oklch(0.26 0.04 78), oklch(0.22 0.02 78))",
              border: "1px solid oklch(0.35 0.05 78)",
              overflow: "hidden",
            }}>
              <Pill tone="ghost" style={{ background: "oklch(0.34 0.05 78)", color: "var(--accent)", border: "none" }}>Coming Aug 15</Pill>
              <h3 className="bj-serif" style={{ fontSize: 22, fontWeight: 400, marginTop: 14, marginBottom: 8 }}>
                Practice past papers on your own.
              </h3>
              <div className="bj-serif" style={{ fontSize: 13, color: "var(--ink-2)", lineHeight: 1.5, marginBottom: 18, textWrap: "pretty" }}>
                Upload any CIE / Edexcel paper. Bujhchi grades each question against the mark scheme, immediately.
              </div>
              <div className="bj-row" style={{ gap: 8 }}>
                <Btn kind="primary" size="sm" style={{ background: "var(--accent)", color: "var(--bg)", borderColor: "var(--accent)" }}>Notify me</Btn>
                <Btn kind="ghost" size="sm" style={{ borderColor: "var(--hairline-strong)" }}>Learn more</Btn>
              </div>
            </div>

            {/* Your batches */}
            <div>
              <SectionHead kicker="Your batches" title="2 teachers · 3 batches" />
              <div className="bj-col" style={{ gap: 8 }}>
                {[
                  { t: "Mr. Tahmid Hasan",  b: "AS Physics · Sat 4 PM" },
                  { t: "Mr. Tahmid Hasan",  b: "Revision Group" },
                  { t: "Ms. Rashida Begum", b: "A-Level Maths · Fri" },
                ].map((b, i) => (
                  <div key={i} className="bj-row" style={{
                    padding: "12px 14px",
                    background: "var(--surface)", border: "1px solid var(--hairline)",
                    borderRadius: 8, gap: 10,
                  }}>
                    <Initials name={b.t} size={28} />
                    <div className="bj-col" style={{ flex: 1, gap: 2 }}>
                      <span style={{ fontSize: 13 }}>{b.b}</span>
                      <span style={{ fontSize: 11, color: "var(--ink-3)" }}>{b.t}</span>
                    </div>
                    <span style={{ color: "var(--ink-3)" }}>›</span>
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

// ── Take assignment — question view with upload ──────────────────
function StudentWebTakeAssignment() {
  return (
    <div className="bj bj-dark" style={{ width: 1320, height: 900, display: "flex", flexDirection: "column" }}>
      <StudentTopBar />
      <main style={{ flex: 1, display: "grid", gridTemplateColumns: "320px 1fr 380px", overflow: "hidden" }}>
        {/* Question rail */}
        <aside style={{ padding: "24px 22px", background: "var(--bg-2)", borderRight: "1px solid var(--hairline)" }}>
          <Crumbs items={["AS Physics", "Mechanics"]} />
          <h2 className="bj-serif" style={{ fontSize: 18, fontWeight: 500, marginTop: 14, marginBottom: 22 }}>
            Mechanics — Forces &amp; Motion
          </h2>

          <div style={{ fontSize: 11, letterSpacing: 0.12, textTransform: "uppercase", color: "var(--ink-3)", fontWeight: 500, marginBottom: 10 }}>
            Your progress
          </div>
          <div className="bj-col" style={{ gap: 4, marginBottom: 22 }}>
            {[
              { n: "Q1", t: "Kinematics", s: "done", marks: "6/6" },
              { n: "Q2", t: "Newton's laws", s: "done", marks: "uploaded" },
              { n: "Q3", t: "Moments", s: "active", marks: "—" },
              { n: "Q4", t: "Work · Energy", s: "todo", marks: "—" },
              { n: "Q5", t: "Momentum", s: "todo", marks: "—" },
            ].map((q, i) => (
              <div key={i} className="bj-row" style={{
                padding: "10px 12px", borderRadius: 6, gap: 10,
                background: q.s === "active" ? "var(--surface)" : "transparent",
                border: q.s === "active" ? "1px solid var(--hairline-strong)" : "1px solid transparent",
              }}>
                <span style={{
                  width: 18, height: 18, borderRadius: 999,
                  background: q.s === "done" ? "var(--sage)" : q.s === "active" ? "var(--accent)" : "transparent",
                  border: q.s === "todo" ? "1px solid var(--hairline-strong)" : "none",
                  color: q.s === "done" || q.s === "active" ? "var(--bg)" : "transparent",
                  display: "grid", placeItems: "center", fontSize: 9, fontWeight: 600,
                }}>{q.s === "done" ? "✓" : ""}</span>
                <span className="bj-mono" style={{ fontSize: 12, color: "var(--ink-2)", minWidth: 22 }}>{q.n}</span>
                <span style={{ flex: 1, fontSize: 13, color: q.s === "active" ? "var(--ink)" : "var(--ink-2)", fontWeight: q.s === "active" ? 500 : 400 }}>{q.t}</span>
              </div>
            ))}
          </div>

          <div style={{
            padding: 14, borderRadius: 10,
            background: "oklch(0.30 0.06 78 / 0.4)", border: "1px solid oklch(0.42 0.07 78)",
          }}>
            <div style={{ fontSize: 11, letterSpacing: 0.12, textTransform: "uppercase", color: "var(--accent)", fontWeight: 500, marginBottom: 4 }}>
              Deadline
            </div>
            <div className="bj-serif" style={{ fontSize: 16, fontWeight: 500 }}>Sun 25 May · 11:59 PM</div>
            <div className="bj-mono" style={{ fontSize: 11, color: "var(--ink-3)", marginTop: 6 }}>2 days · 14 hours left</div>
          </div>

          <Btn kind="ghost" size="md" style={{ width: "100%", justifyContent: "center", marginTop: 14, borderColor: "var(--hairline-strong)" }}>
            Save and exit
          </Btn>
        </aside>

        {/* Question + answer upload */}
        <section style={{ padding: "32px 48px", overflow: "hidden" }}>
          <div className="bj-row" style={{ gap: 12, alignItems: "baseline", marginBottom: 14 }}>
            <span className="bj-mono" style={{ fontSize: 14, color: "var(--accent)" }}>Q3</span>
            <Pill tone="ghost">3 marks</Pill>
            <Pill tone="ghost">Moments</Pill>
          </div>
          <h1 className="bj-serif" style={{ fontSize: 22, fontWeight: 500, lineHeight: 1.4, marginBottom: 8, textWrap: "pretty", maxWidth: 640 }}>
            A 6.0 m beam pivots at A. A 40 N force acts perpendicular to the beam at 0.6 m from A.
          </h1>
          <div className="bj-serif" style={{ fontSize: 16, color: "var(--ink-2)", lineHeight: 1.55, maxWidth: 640, marginBottom: 32 }}>
            Calculate the moment about A and state its direction.
          </div>

          <div style={{
            padding: 28, borderRadius: 14,
            border: "1.5px dashed var(--hairline-strong)",
            background: "var(--bg-2)",
            display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12,
            minHeight: 320,
          }}>
            <AnswerPhoto label="IMG_4128 · page 1" w="100%" h={280} />
            <div className="bj-col" style={{ gap: 12, alignItems: "center", justifyContent: "center" }}>
              <div style={{ width: 48, height: 48, borderRadius: 999, border: "1.5px solid var(--accent)", display: "grid", placeItems: "center", color: "var(--accent)", fontSize: 24 }}>+</div>
              <div className="bj-col" style={{ alignItems: "center", gap: 4 }}>
                <span style={{ fontSize: 13, color: "var(--ink)" }}>Add another photo</span>
                <span style={{ fontSize: 11, color: "var(--ink-3)" }}>Multi-page answer? Add up to 4.</span>
              </div>
            </div>
          </div>

          <div className="bj-row" style={{ gap: 12, marginTop: 18, fontSize: 12, color: "var(--ink-3)" }}>
            <span>1 photo added</span><span>·</span>
            <span>Clear, well-lit, full answer in frame</span>
          </div>

          <div className="bj-row" style={{ justifyContent: "space-between", marginTop: 36, paddingTop: 22, borderTop: "1px solid var(--hairline)" }}>
            <Btn kind="ghost" style={{ borderColor: "var(--hairline-strong)" }}>← Q2</Btn>
            <div className="bj-row" style={{ gap: 10 }}>
              <Btn kind="ghost" style={{ borderColor: "var(--hairline-strong)" }}>Save and continue later</Btn>
              <Btn kind="primary" style={{ background: "var(--accent)", color: "var(--bg)", borderColor: "var(--accent)" }}>Save Q3 →</Btn>
            </div>
          </div>
        </section>

        {/* Guidance rail */}
        <aside style={{ padding: "32px 24px", background: "var(--bg-2)", borderLeft: "1px solid var(--hairline)" }}>
          <SectionHead kicker="Photo tips" title="So Bujhchi can read your answer" />
          <div className="bj-col" style={{ gap: 14, marginTop: 4, fontSize: 13, color: "var(--ink-2)", lineHeight: 1.55 }}>
            <div className="bj-row" style={{ gap: 10, alignItems: "flex-start" }}>
              <span className="bj-dot accent" style={{ marginTop: 6 }} />
              <span>Place the page on a flat surface, well lit.</span>
            </div>
            <div className="bj-row" style={{ gap: 10, alignItems: "flex-start" }}>
              <span className="bj-dot accent" style={{ marginTop: 6 }} />
              <span>Capture the whole answer including any working out.</span>
            </div>
            <div className="bj-row" style={{ gap: 10, alignItems: "flex-start" }}>
              <span className="bj-dot accent" style={{ marginTop: 6 }} />
              <span>Long answer? Use multiple photos in order.</span>
            </div>
            <div className="bj-row" style={{ gap: 10, alignItems: "flex-start" }}>
              <span className="bj-dot accent" style={{ marginTop: 6 }} />
              <span>You can replace a photo before submitting.</span>
            </div>
          </div>

          <div style={{ marginTop: 32, padding: 14, borderRadius: 10, background: "var(--surface)", border: "1px solid var(--hairline)" }}>
            <div style={{ fontSize: 11, letterSpacing: 0.12, textTransform: "uppercase", color: "var(--ink-3)", fontWeight: 500, marginBottom: 6 }}>What happens next</div>
            <div className="bj-serif" style={{ fontSize: 12.5, color: "var(--ink-2)", lineHeight: 1.5 }}>
              When you've finished all questions, press <span style={{ color: "var(--ink)" }}>Submit assignment</span>.
              Grading runs after the deadline.
            </div>
          </div>
        </aside>
      </main>
    </div>
  );
}

// ── Feedback view — student sees their results ───────────────────
function StudentWebFeedback() {
  const subparts = [
    { l: "Identifies pivot and perpendicular distance", m: "1/1", tone: "sage" },
    { l: "Calculates moment as F × d correctly",         m: "1/1", tone: "sage" },
    { l: "States final answer with unit (N m)",          m: "0/1", tone: "clay", note: "You wrote 24 with no unit." },
  ];
  return (
    <div className="bj bj-dark" style={{ width: 1320, height: 980, display: "flex", flexDirection: "column" }}>
      <StudentTopBar />
      <main style={{ flex: 1, padding: "26px 56px 40px", overflow: "hidden" }}>
        <div className="bj-row" style={{ justifyContent: "space-between", marginBottom: 22 }}>
          <Crumbs items={["My work", "Mechanics — Forces & Motion", "Feedback"]} />
          <div className="bj-row" style={{ gap: 14, fontSize: 13, color: "var(--ink-3)" }}>
            <span>Released 2 hours ago</span>
            <Pill tone="ghost">Mr. Tahmid · AS Physics</Pill>
          </div>
        </div>

        {/* Result header */}
        <div className="bj-row" style={{ gap: 28, alignItems: "center", marginBottom: 36, paddingBottom: 28, borderBottom: "1px solid var(--hairline)" }}>
          <Ring value={31} max={40} size={120} thickness={6} tone="sage"
            label={<><span className="bj-serif bj-num" style={{ fontSize: 32 }}>31</span><span style={{ fontSize: 14, color: "var(--ink-3)" }}>/40</span></>}
            sub="78% · Strong" />
          <div className="bj-col" style={{ flex: 1, gap: 8 }}>
            <h1 className="bj-serif" style={{ fontSize: 28, fontWeight: 400 }}>Mechanics — Forces &amp; Motion</h1>
            <div className="bj-serif" style={{ fontSize: 16, color: "var(--ink-2)", lineHeight: 1.5, maxWidth: 640, textWrap: "pretty" }}>
              Strong work overall. You got the methods right on every question. The marks you lost were on final-answer details — units, mostly. Fix that habit and the next paper looks very different.
            </div>
            <div className="bj-row" style={{ gap: 14, fontSize: 12, color: "var(--ink-3)", marginTop: 6 }}>
              <span><span className="bj-num" style={{ color: "var(--sage)" }}>3</span> answers full marks</span>
              <span>·</span>
              <span><span className="bj-num" style={{ color: "var(--straw)" }}>2</span> partial</span>
              <span>·</span>
              <span><span className="bj-num" style={{ color: "var(--ink-2)" }}>5/5</span> submitted</span>
            </div>
          </div>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "260px 1fr", gap: 32 }}>
          {/* Question list */}
          <aside>
            <SectionHead kicker="Your answers" title="By question" />
            <div className="bj-col" style={{ gap: 8 }}>
              {[
                { n: "Q1", t: "Kinematics",      m: "6/6", tone: "sage", on: false },
                { n: "Q2", t: "Newton's laws",   m: "8/8", tone: "sage", on: false },
                { n: "Q3", t: "Moments",         m: "5/9", tone: "clay", on: true  },
                { n: "Q4", t: "Work · Energy",   m: "7/9", tone: "straw", on: false },
                { n: "Q5", t: "Momentum",        m: "5/8", tone: "straw", on: false },
              ].map((q, i) => (
                <div key={i} className="bj-row" style={{
                  padding: "12px 14px", gap: 10, borderRadius: 8,
                  background: q.on ? "var(--surface)" : "transparent",
                  border: q.on ? "1px solid var(--hairline-strong)" : "1px solid transparent",
                }}>
                  <span className="bj-mono" style={{ fontSize: 12, color: "var(--ink-3)" }}>{q.n}</span>
                  <span style={{ flex: 1, fontSize: 13, color: q.on ? "var(--ink)" : "var(--ink-2)", fontWeight: q.on ? 500 : 400 }}>{q.t}</span>
                  <span className="bj-serif bj-num" style={{ fontSize: 13, color: `var(--${q.tone})` }}>{q.m}</span>
                </div>
              ))}
            </div>
          </aside>

          {/* Question detail */}
          <section>
            <div className="bj-row" style={{ gap: 12, marginBottom: 14 }}>
              <Pill tone="ghost">Q3 · Moments</Pill>
              <Pill tone="clay">2 marks lost</Pill>
            </div>
            <h2 className="bj-serif" style={{ fontSize: 20, fontWeight: 500, lineHeight: 1.4, marginBottom: 24, maxWidth: 640 }}>
              Calculate the moment about pivot A.
            </h2>

            <div style={{ display: "grid", gridTemplateColumns: "260px 1fr", gap: 24 }}>
              <div className="bj-col" style={{ gap: 8 }}>
                <span style={{ fontSize: 11, letterSpacing: 0.12, textTransform: "uppercase", color: "var(--ink-3)", fontWeight: 500 }}>Your answer</span>
                <AnswerPhoto label="IMG_4128" w={260} h={280} />
              </div>
              <div className="bj-col" style={{ gap: 18 }}>
                <div className="bj-row" style={{ gap: 16, alignItems: "center" }}>
                  <MarkBadge value={2} max={3} tone="clay" size={64} />
                  <div className="bj-col" style={{ gap: 4 }}>
                    <div className="bj-serif" style={{ fontSize: 16, fontWeight: 500 }}>2 of 3 marks</div>
                    <div style={{ fontSize: 12, color: "var(--ink-3)" }}>Method right · final unit missing</div>
                  </div>
                </div>

                <div className="bj-col" style={{ gap: 8 }}>
                  <span style={{ fontSize: 11, letterSpacing: 0.12, textTransform: "uppercase", color: "var(--ink-3)", fontWeight: 500 }}>How marks were awarded</span>
                  {subparts.map((r, i) => (
                    <div key={i} className="bj-row" style={{ gap: 12, padding: "10px 12px", border: "1px solid var(--hairline)", borderRadius: 8 }}>
                      <span className={`bj-dot ${r.tone}`} style={{ marginTop: 5 }} />
                      <div className="bj-col" style={{ flex: 1, gap: 2 }}>
                        <span style={{ fontSize: 13, color: "var(--ink-2)" }}>{r.l}</span>
                        {r.note && <span style={{ fontSize: 11, color: "var(--clay)" }}>{r.note}</span>}
                      </div>
                      <span className="bj-serif bj-num" style={{ fontSize: 13, color: r.tone === "clay" ? "var(--clay)" : "var(--sage)" }}>{r.m}</span>
                    </div>
                  ))}
                </div>

                {/* Feedback */}
                <div style={{ padding: 16, borderRadius: 10, background: "oklch(0.30 0.06 78 / 0.3)", borderLeft: "2px solid var(--accent)" }}>
                  <div style={{ fontSize: 11, letterSpacing: 0.12, textTransform: "uppercase", color: "var(--accent)", fontWeight: 500, marginBottom: 6 }}>
                    Where you can improve
                  </div>
                  <div className="bj-serif" style={{ fontSize: 14, color: "var(--ink)", lineHeight: 1.55, textWrap: "pretty" }}>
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

// ── Submit confirmation modal ────────────────────────────────────
function StudentWebSubmit() {
  return (
    <div className="bj bj-dark" style={{ width: 1320, height: 820, position: "relative", overflow: "hidden" }}>
      <div style={{ position: "absolute", inset: 0, filter: "blur(2px)", opacity: 0.3, pointerEvents: "none" }}>
        <StudentTopBar />
      </div>
      <div style={{ position: "absolute", inset: 0, background: "oklch(0.05 0.005 80 / 0.65)" }} />

      <div style={{
        position: "absolute", top: "50%", left: "50%", transform: "translate(-50%, -50%)",
        width: 540, background: "var(--surface)", borderRadius: 16,
        border: "1px solid var(--hairline-strong)",
        boxShadow: "0 24px 80px black",
        overflow: "hidden",
      }}>
        <div style={{ padding: 36 }}>
          <div style={{ fontSize: 11, letterSpacing: 0.14, textTransform: "uppercase", color: "var(--ink-3)", fontWeight: 500, marginBottom: 14 }}>
            Submit assignment
          </div>
          <h2 className="bj-serif" style={{ fontSize: 26, fontWeight: 400, lineHeight: 1.25, marginBottom: 14, textWrap: "pretty" }}>
            Ready to hand this in?
          </h2>
          <div className="bj-serif" style={{ fontSize: 14, color: "var(--ink-2)", lineHeight: 1.55, marginBottom: 24, textWrap: "pretty" }}>
            You've uploaded all 5 answers. You can reopen this assignment to edit before the deadline. After the deadline closes, grading runs.
          </div>

          <div className="bj-col" style={{ gap: 8, padding: "16px 0", borderTop: "1px solid var(--hairline)", borderBottom: "1px solid var(--hairline)" }}>
            <div className="bj-row" style={{ justifyContent: "space-between", fontSize: 13 }}>
              <span style={{ color: "var(--ink-3)" }}>Questions answered</span>
              <span className="bj-num">5 of 5</span>
            </div>
            <div className="bj-row" style={{ justifyContent: "space-between", fontSize: 13 }}>
              <span style={{ color: "var(--ink-3)" }}>Photos uploaded</span>
              <span className="bj-num">8</span>
            </div>
            <div className="bj-row" style={{ justifyContent: "space-between", fontSize: 13 }}>
              <span style={{ color: "var(--ink-3)" }}>Deadline</span>
              <span>Sun 25 May · 11:59 PM</span>
            </div>
          </div>

          <div className="bj-row" style={{ gap: 12, marginTop: 24 }}>
            <Btn kind="ghost" style={{ flex: 1, justifyContent: "center", borderColor: "var(--hairline-strong)" }}>Keep editing</Btn>
            <Btn kind="primary" style={{ flex: 2, justifyContent: "center", background: "var(--accent)", color: "var(--bg)", borderColor: "var(--accent)" }}>
              Submit assignment
            </Btn>
          </div>
        </div>
      </div>
    </div>
  );
}

Object.assign(window, {
  StudentTopBar, StudentWebHome, StudentWebTakeAssignment, StudentWebFeedback, StudentWebSubmit,
});
