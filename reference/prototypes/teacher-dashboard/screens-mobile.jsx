// Bujhchi — Mobile companion screens (iOS + Android)
// Same visual system, narrower canvas, single-column.

// Small mobile-shared helpers ---------------------------------------
const MobSection = ({ kicker, title, action, children, style }) => (
  <div className="bj-col" style={{ gap: 12, ...style }}>
    <div className="bj-row" style={{ justifyContent: "space-between", alignItems: "flex-end" }}>
      <div className="bj-col" style={{ gap: 2 }}>
        {kicker && <div style={{ fontSize: 10, letterSpacing: 0.14, textTransform: "uppercase", color: "var(--ink-3)", fontWeight: 500 }}>{kicker}</div>}
        <span className="bj-serif" style={{ fontSize: 16, fontWeight: 500 }}>{title}</span>
      </div>
      {action}
    </div>
    {children}
  </div>
);

// ── iOS — Teacher Home ───────────────────────────────────────────
function IOSHome() {
  return (
    <IOSDevice title={null}>
      <div className="bj" style={{ minHeight: "100%", background: "var(--bg)", paddingBottom: 32 }}>
        {/* Header */}
        <div className="bj-row" style={{ padding: "8px 20px 16px", justifyContent: "space-between" }}>
          <div className="bj-col" style={{ gap: 4 }}>
            <span style={{ fontSize: 11, color: "var(--ink-3)" }}>Tue 19 May</span>
            <Logo size={17} />
          </div>
          <div className="bj-row" style={{ gap: 10, alignItems: "center" }}>
            <div className="bj-col" style={{ alignItems: "flex-end", gap: 0, lineHeight: 1.1 }}>
              <span className="bj-mono" style={{ fontSize: 13, color: "var(--ink)" }}>312</span>
              <span style={{ fontSize: 10, color: "var(--ink-3)" }}>checks · 19d</span>
            </div>
            <Initials name="Tahmid Hasan" size={30} />
          </div>
        </div>

        <div className="bj-col" style={{ padding: "0 20px", gap: 24 }}>
          {/* Greeting */}
          <div className="bj-col" style={{ gap: 4 }}>
            <h1 className="bj-serif" style={{ fontSize: 26, fontWeight: 400, letterSpacing: -0.01 }}>
              Good morning, Tahmid.
            </h1>
            <div className="bj-serif" style={{ fontSize: 13, color: "var(--ink-2)", lineHeight: 1.4 }}>
              Three reports are ready to read. AS Physics first.
            </div>
          </div>

          {/* Held-batch banner */}
          <div className="bj-row" style={{
            padding: 12, borderRadius: 12, gap: 10,
            background: "oklch(0.97 0.025 75)",
            border: "1px solid oklch(0.86 0.06 75)",
          }}>
            <div style={{ width: 6, height: 6, borderRadius: 999, background: "var(--straw)", marginTop: 6 }} />
            <div className="bj-col" style={{ flex: 1, gap: 4 }}>
              <span style={{ fontSize: 12, fontWeight: 500, color: "var(--ink)" }}>
                A2 Physics · Capacitance is held
              </span>
              <span style={{ fontSize: 11, color: "var(--ink-3)", lineHeight: 1.4 }}>
                Needs 42 more checks to release results.
              </span>
              <div className="bj-row" style={{ gap: 8, marginTop: 4 }}>
                <Btn kind="primary" size="sm" style={{ padding: "5px 12px", fontSize: 12 }}>Top up</Btn>
                <Btn kind="ghost" size="sm" style={{ padding: "5px 12px", fontSize: 12 }}>Later</Btn>
              </div>
            </div>
          </div>

          {/* Recent diagnoses */}
          <MobSection kicker="Class Diagnosis" title="Latest reports">
            {[
              { batch: "AS Physics", t: "Forces & Motion", avg: "26/40", pct: 65, tone: "clay",
                line: "Many lost marks on units, even where the method was right." },
              { batch: "O-Level Physics", t: "Thermal Physics", avg: "18/30", pct: 60, tone: "straw",
                line: "Conduction strong; convection often missing density." },
              { batch: "Revision Group", t: "Past Paper · 2023", avg: "42/60", pct: 70, tone: "sage",
                line: "Quantum questions left blank by half the group." },
            ].map((r, i) => (
              <div key={i} className="bj-card" style={{ padding: 14 }}>
                <div className="bj-row" style={{ justifyContent: "space-between", marginBottom: 6 }}>
                  <span style={{ fontSize: 10, color: "var(--ink-3)", textTransform: "uppercase", letterSpacing: 0.08 }}>{r.batch}</span>
                  <span className="bj-serif bj-num" style={{ fontSize: 13, color: "var(--ink)" }}>{r.avg} · {r.pct}%</span>
                </div>
                <div className="bj-serif" style={{ fontSize: 15, fontWeight: 500, marginBottom: 6 }}>{r.t}</div>
                <div className="bj-serif" style={{ fontSize: 12.5, color: "var(--ink-2)", lineHeight: 1.45, textWrap: "pretty" }}>{r.line}</div>
                <div className="bj-row" style={{ marginTop: 10, justifyContent: "space-between" }}>
                  <Pill tone={r.tone}>Read first</Pill>
                  <span style={{ fontSize: 12, color: "var(--accent)" }}>Open →</span>
                </div>
              </div>
            ))}
          </MobSection>

          {/* Batches */}
          <MobSection kicker="Batches" title="Your classes" action={<span style={{ fontSize: 12, color: "var(--accent)" }}>+ New</span>}>
            <div className="bj-card" style={{ padding: 0 }}>
              {[
                { n: "AS Physics", s: "Sat 4 PM · 38 students", dot: "clay" },
                { n: "A2 Physics", s: "Sun 6 PM · 24 students", dot: "straw" },
                { n: "O-Level Physics", s: "Fri 3 PM · 41 students", dot: null },
                { n: "Revision Group", s: "12 students", dot: null },
              ].map((b, i, arr) => (
                <div key={i} className="bj-row" style={{
                  padding: "12px 14px", gap: 12,
                  borderBottom: i < arr.length - 1 ? "1px solid var(--hairline)" : "none",
                }}>
                  <div className="bj-col" style={{ flex: 1, gap: 2 }}>
                    <div className="bj-row" style={{ gap: 8 }}>
                      <span style={{ fontSize: 14, color: "var(--ink)" }}>{b.n}</span>
                      {b.dot && <span className={`bj-dot ${b.dot}`} />}
                    </div>
                    <span style={{ fontSize: 11, color: "var(--ink-3)" }}>{b.s}</span>
                  </div>
                  <span style={{ color: "var(--ink-3)" }}>›</span>
                </div>
              ))}
            </div>
          </MobSection>
        </div>
      </div>
    </IOSDevice>
  );
}

// ── iOS — Class Diagnosis ────────────────────────────────────────
function IOSDiagnosis() {
  return (
    <IOSDevice title={null}>
      <div className="bj" style={{ minHeight: "100%", background: "var(--bg)", paddingBottom: 32 }}>
        {/* Compact nav */}
        <div className="bj-row" style={{ padding: "8px 16px 14px", justifyContent: "space-between", alignItems: "center" }}>
          <span style={{ fontSize: 16, color: "var(--accent)" }}>‹ AS Physics</span>
          <span style={{ fontSize: 13, color: "var(--ink)", fontWeight: 500 }}>Class Diagnosis</span>
          <span style={{ fontSize: 13, color: "var(--ink-3)" }}>···</span>
        </div>

        <div className="bj-col" style={{ padding: "0 18px", gap: 22 }}>
          {/* Assignment context */}
          <div className="bj-col" style={{ gap: 8 }}>
            <div className="bj-row" style={{ gap: 6 }}>
              <Pill tone="ghost">CIE 9702</Pill>
              <Pill tone="sage">Processed 2h ago</Pill>
            </div>
            <h1 className="bj-serif" style={{ fontSize: 22, fontWeight: 400, lineHeight: 1.2 }}>
              Mechanics — Forces &amp; Motion
            </h1>
          </div>

          {/* Diagnosis hero */}
          <div className="bj-col" style={{ gap: 14, padding: "14px 0 18px", borderBottom: "1px solid var(--hairline)" }}>
            <span style={{ fontSize: 10, letterSpacing: 0.14, textTransform: "uppercase", color: "var(--ink-3)", fontWeight: 500 }}>
              What Bujhchi noticed
            </span>
            <div className="bj-serif" style={{ fontSize: 19, lineHeight: 1.32, color: "var(--ink)", textWrap: "pretty" }}>
              Most of the batch handled the method, but <span style={{ background: "linear-gradient(transparent 60%, var(--clay-soft) 60%)" }}>14 students lost marks on final-answer details</span> — mostly missing units.
            </div>

            {/* Context strip */}
            <div className="bj-row" style={{ gap: 16, padding: "12px 14px", borderRadius: 12, border: "1px solid var(--hairline)", background: "var(--surface)" }}>
              <div className="bj-col" style={{ gap: 2 }}>
                <span className="bj-serif bj-num" style={{ fontSize: 22, fontWeight: 500 }}>26<span style={{ fontSize: 11, color: "var(--ink-3)", fontFamily: "var(--mono)" }}>/40</span></span>
                <span style={{ fontSize: 10, color: "var(--ink-3)" }}>Average · 65%</span>
              </div>
              <div style={{ width: 1, background: "var(--hairline)" }} />
              <div className="bj-col" style={{ gap: 4, flex: 1 }}>
                <div className="bj-row" style={{ gap: 10, fontSize: 11 }}>
                  <span className="bj-num" style={{ color: "var(--ink)" }}>31</span>
                  <span style={{ color: "var(--ink-3)" }}>submitted</span>
                </div>
                <div className="bj-row" style={{ gap: 10, fontSize: 11 }}>
                  <span className="bj-num" style={{ color: "var(--clay)" }}>6</span>
                  <span style={{ color: "var(--ink-3)" }}>missing</span>
                </div>
                <div className="bj-row" style={{ gap: 10, fontSize: 11 }}>
                  <span className="bj-num" style={{ color: "var(--straw)" }}>2</span>
                  <span style={{ color: "var(--ink-3)" }}>unreadable</span>
                </div>
              </div>
            </div>
          </div>

          {/* Top weak points */}
          <MobSection kicker="Top weak points" title="Where marks were lost">
            {WEAK_POINTS.slice(0, 3).map((w, i) => (
              <div key={i} className="bj-card" style={{ padding: 14 }}>
                <div className="bj-row" style={{ justifyContent: "space-between", marginBottom: 6 }}>
                  <span className="bj-serif" style={{ fontSize: 14, fontWeight: 500 }}>{w.topic}</span>
                  <span className="bj-serif bj-num" style={{ fontSize: 18, color: "var(--clay)" }}>{w.count}</span>
                </div>
                <div style={{ fontSize: 11, color: "var(--ink-3)", marginBottom: 8 }}>{w.subtopic}</div>
                <FrequencyBar count={w.count} total={31} tone={w.tone} width="100%" />
                <div className="bj-serif" style={{ fontSize: 12.5, color: "var(--ink-2)", marginTop: 10, lineHeight: 1.45 }}>
                  {w.pattern}
                </div>
                <div className="bj-row" style={{ marginTop: 8, gap: 6 }}>
                  {w.qs.map((q, j) => <Pill key={j} tone="ghost">{q}</Pill>)}
                </div>
              </div>
            ))}
          </MobSection>

          {/* Students to check in with */}
          <MobSection kicker="Attention" title="Students to check in with">
            {STUDENTS_TO_CHECK.slice(0,3).map((s, i) => (
              <div key={i} className="bj-row" style={{ gap: 10, padding: "10px 12px", border: "1px solid var(--hairline)", borderRadius: 10, background: "var(--surface)" }}>
                <Initials name={s.name} size={30} tone={s.tone} />
                <div className="bj-col" style={{ flex: 1, gap: 2 }}>
                  <div className="bj-row" style={{ justifyContent: "space-between" }}>
                    <span style={{ fontSize: 13, fontWeight: 500 }}>{s.name}</span>
                    <span className="bj-serif bj-num" style={{ fontSize: 12, color: s.tone === "straw" ? "var(--ink-3)" : "var(--ink)" }}>{s.marks}</span>
                  </div>
                  <span style={{ fontSize: 11, color: "var(--ink-2)", lineHeight: 1.4 }}>{s.reason}</span>
                </div>
              </div>
            ))}
          </MobSection>

          {/* Notable performance */}
          <MobSection kicker="Notable" title="Worth a mention">
            <div className="bj-card" style={{ padding: 14 }}>
              {NOTABLE.map((s, i) => (
                <div key={i} className="bj-row" style={{
                  padding: "10px 0", gap: 10,
                  borderBottom: i < NOTABLE.length - 1 ? "1px solid var(--hairline)" : "none",
                }}>
                  <Initials name={s.name} size={28} tone="sage" />
                  <div className="bj-col" style={{ flex: 1, gap: 2 }}>
                    <span style={{ fontSize: 13, fontWeight: 500 }}>{s.name}</span>
                    <span style={{ fontSize: 11, color: "var(--ink-2)", lineHeight: 1.4 }}>{s.note}</span>
                  </div>
                </div>
              ))}
            </div>
          </MobSection>
        </div>
      </div>
    </IOSDevice>
  );
}

// ── Android — Class Diagnosis (Material 3 cadence) ───────────────
function AndroidDiagnosis() {
  return (
    <AndroidDevice title="Class Diagnosis" large={false}>
      <div className="bj" style={{ minHeight: "100%", background: "var(--bg)", paddingBottom: 32 }}>
        <div className="bj-col" style={{ padding: "8px 16px 0", gap: 18 }}>

          {/* Assignment context */}
          <div className="bj-col" style={{ gap: 8 }}>
            <div className="bj-row" style={{ gap: 6 }}>
              <Pill tone="ghost">AS Physics</Pill>
              <Pill tone="ghost">CIE 9702</Pill>
              <Pill tone="sage">2h ago</Pill>
            </div>
            <h1 className="bj-serif" style={{ fontSize: 22, fontWeight: 400, lineHeight: 1.18 }}>
              Mechanics — Forces &amp; Motion
            </h1>
            <div className="bj-row" style={{ gap: 14, fontSize: 11, color: "var(--ink-3)" }}>
              <span><span className="bj-num" style={{ color: "var(--ink)" }}>31</span> submitted</span>
              <span><span className="bj-num" style={{ color: "var(--clay)" }}>6</span> missing</span>
              <span><span className="bj-num" style={{ color: "var(--straw)" }}>2</span> unreadable</span>
            </div>
          </div>

          {/* Hero diagnosis card */}
          <div style={{ padding: 16, borderRadius: 16, background: "var(--surface)", border: "1px solid var(--hairline)" }}>
            <div style={{ fontSize: 10, letterSpacing: 0.14, textTransform: "uppercase", color: "var(--ink-3)", fontWeight: 500, marginBottom: 8 }}>
              What Bujhchi noticed
            </div>
            <div className="bj-serif" style={{ fontSize: 18, lineHeight: 1.32, color: "var(--ink)", textWrap: "pretty" }}>
              Most of the batch handled the calculation method, but <span style={{ background: "linear-gradient(transparent 60%, var(--clay-soft) 60%)" }}>14 students lost marks on final-answer details</span> — especially missing units.
            </div>
            <div className="bj-row" style={{ marginTop: 14, gap: 12 }}>
              <Ring value={26} max={40} size={56} thickness={4}
                label={<span style={{ fontSize: 15 }}>65%</span>} sub="Average" />
              <div className="bj-col" style={{ gap: 4, flex: 1, paddingLeft: 4, justifyContent: "center" }}>
                <span style={{ fontSize: 10, color: "var(--ink-3)" }}>Score distribution</span>
                <Distribution buckets={[1,2,4,5,7,6,4,2]} total={31} width={200} height={28} />
              </div>
            </div>
          </div>

          {/* Tabs */}
          <div className="bj-row bj-hair-b" style={{ gap: 22, fontSize: 13 }}>
            <span style={{ color: "var(--ink)", borderBottom: "2px solid var(--ink)", paddingBottom: 10, fontWeight: 500 }}>Diagnosis</span>
            <span style={{ color: "var(--ink-3)", paddingBottom: 10 }}>Full Results</span>
            <span style={{ color: "var(--ink-3)", paddingBottom: 10 }}>Per question</span>
          </div>

          {/* Top weak points */}
          <MobSection kicker="Top weak points" title="Where marks were lost">
            {WEAK_POINTS.slice(0, 3).map((w, i) => (
              <div key={i} className="bj-row" style={{ padding: "12px 0", gap: 12, borderBottom: i < 2 ? "1px solid var(--hairline)" : "none", alignItems: "flex-start" }}>
                <div className="bj-col" style={{ flex: 1, gap: 4 }}>
                  <span className="bj-serif" style={{ fontSize: 14, fontWeight: 500 }}>{w.topic}</span>
                  <span style={{ fontSize: 11, color: "var(--ink-3)" }}>{w.subtopic}</span>
                  <div className="bj-serif" style={{ fontSize: 12, color: "var(--ink-2)", lineHeight: 1.45, marginTop: 4 }}>
                    {w.pattern}
                  </div>
                </div>
                <div className="bj-col" style={{ alignItems: "flex-end", gap: 6, minWidth: 70 }}>
                  <span className="bj-serif bj-num" style={{ fontSize: 20, color: "var(--clay)" }}>{w.count}</span>
                  <FrequencyBar count={w.count} total={31} tone={w.tone} width={64} />
                </div>
              </div>
            ))}
          </MobSection>

          {/* Recommended next focus */}
          <div style={{ padding: 14, borderRadius: 14, background: "var(--surface-2)", border: "1px solid var(--hairline)" }}>
            <span style={{ fontSize: 10, letterSpacing: 0.14, textTransform: "uppercase", color: "var(--ink-3)", fontWeight: 500 }}>
              Recommended next focus
            </span>
            <div className="bj-serif" style={{ fontSize: 14, color: "var(--ink)", marginTop: 6, lineHeight: 1.4 }}>
              Final-answer units in moment and momentum questions.
            </div>
          </div>
        </div>
      </div>
    </AndroidDevice>
  );
}

// ── Android — Drilldown ──────────────────────────────────────────
function AndroidDrilldown() {
  return (
    <AndroidDevice title="Missing units">
      <div className="bj" style={{ minHeight: "100%", background: "var(--bg)", paddingBottom: 32 }}>
        <div className="bj-col" style={{ padding: "8px 16px 0", gap: 18 }}>
          <div className="bj-col" style={{ gap: 6 }}>
            <div className="bj-row" style={{ gap: 6 }}>
              <Pill tone="ink">Moments &amp; equilibrium</Pill>
              <Pill tone="clay">14 students</Pill>
            </div>
            <h1 className="bj-serif" style={{ fontSize: 22, fontWeight: 400, lineHeight: 1.2 }}>
              Missing units in the final answer
            </h1>
            <div className="bj-serif" style={{ fontSize: 13, color: "var(--ink-2)", lineHeight: 1.45 }}>
              Most had the correct method. The mark loss was on the last step — writing the value without its unit.
            </div>
          </div>

          {/* Selected student answer */}
          <div className="bj-card" style={{ padding: 14 }}>
            <div className="bj-row" style={{ gap: 10, marginBottom: 12 }}>
              <Initials name="Zayd Chowdhury" size={32} tone="accent" />
              <div className="bj-col" style={{ flex: 1, gap: 2 }}>
                <span style={{ fontSize: 13, fontWeight: 500 }}>Zayd Chowdhury</span>
                <span style={{ fontSize: 11, color: "var(--ink-3)" }}>Q3(b) · Moments about pivot A</span>
              </div>
              <MarkBadge value={2} max={3} tone="clay" size={42} />
            </div>

            <AnswerPhoto label="ANSWER · IMG_4128" w="100%" h={180} />

            <div className="bj-col" style={{ gap: 6, marginTop: 12 }}>
              {[
                { l: "Identifies pivot",                  m: "1/1", tone: "sage" },
                { l: "Calculates F × d correctly",        m: "1/1", tone: "sage" },
                { l: "Final answer with unit (N m)",      m: "0/1", tone: "clay" },
              ].map((r, i) => (
                <div key={i} className="bj-row" style={{ gap: 8, padding: "6px 0" }}>
                  <span className={`bj-dot ${r.tone}`} />
                  <span style={{ flex: 1, fontSize: 12, color: "var(--ink-2)" }}>{r.l}</span>
                  <span className="bj-serif bj-num" style={{ fontSize: 12, color: r.tone === "clay" ? "var(--clay)" : "var(--sage)" }}>{r.m}</span>
                </div>
              ))}
            </div>

            <div style={{ marginTop: 12, padding: 12, background: "var(--bg-2)", borderRadius: 8, borderLeft: "2px solid var(--accent)" }}>
              <div style={{ fontSize: 10, letterSpacing: 0.12, textTransform: "uppercase", color: "var(--ink-3)", fontWeight: 500, marginBottom: 4 }}>Feedback</div>
              <div className="bj-serif" style={{ fontSize: 12.5, color: "var(--ink)", lineHeight: 1.5 }}>
                Method and calculation correct — moment is 24. Mark scheme requires the unit (N m).
              </div>
            </div>
          </div>

          {/* Other affected students */}
          <MobSection kicker="Affected students" title="14 total · jump to">
            <div className="bj-col" style={{ gap: 0, border: "1px solid var(--hairline)", borderRadius: 10, overflow: "hidden", background: "var(--surface)" }}>
              {[
                { n: "Tahsin Karim",  q: "Q5",     k: "Forgot N m on torque." },
                { n: "Rafiq Ahmed",   q: "Q3, Q5", k: "Numeric only." },
                { n: "Maya Begum",    q: "Q5",     k: "Wrote 'kg·m'." },
                { n: "Nadia Hossain", q: "Q3",     k: "Missing unit." },
              ].map((s, i, arr) => (
                <div key={i} className="bj-row" style={{ padding: "10px 12px", gap: 10, borderBottom: i < arr.length - 1 ? "1px solid var(--hairline)" : "none" }}>
                  <Initials name={s.n} size={26} />
                  <div className="bj-col" style={{ flex: 1, gap: 2 }}>
                    <div className="bj-row" style={{ justifyContent: "space-between" }}>
                      <span style={{ fontSize: 13 }}>{s.n}</span>
                      <span className="bj-mono" style={{ fontSize: 10, color: "var(--ink-3)" }}>{s.q}</span>
                    </div>
                    <span style={{ fontSize: 11, color: "var(--ink-3)" }}>{s.k}</span>
                  </div>
                </div>
              ))}
            </div>
          </MobSection>
        </div>
      </div>
    </AndroidDevice>
  );
}

Object.assign(window, { IOSHome, IOSDiagnosis, AndroidDiagnosis, AndroidDrilldown });
