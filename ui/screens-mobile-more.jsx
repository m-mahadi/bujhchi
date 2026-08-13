// Bujhchi — Mobile screens, part 2: more teacher + student mobile screens

// ─── iOS — Student Progress (compact) ───────────────────────────────
function IOSStudentProgress() {
  return (
    <IOSDevice title={null}>
      <div className="bj" style={{ minHeight: "100%", background: "var(--bg)", paddingBottom: 32 }}>
        <div className="bj-row" style={{ padding: "8px 16px 14px", justifyContent: "space-between" }}>
          <span style={{ fontSize: 16, color: "var(--accent)" }}>‹ Students</span>
          <span style={{ fontSize: 13, color: "var(--ink-3)" }}>···</span>
        </div>

        <div className="bj-col" style={{ padding: "0 18px", gap: 22 }}>
          <div className="bj-row" style={{ gap: 14, alignItems: "center" }}>
            <Initials name="Nadia Hossain" size={60} />
            <div className="bj-col" style={{ gap: 4 }}>
              <h1 className="bj-serif" style={{ fontSize: 20, fontWeight: 400 }}>Nadia Hossain</h1>
              <span style={{ fontSize: 11, color: "var(--ink-3)" }}>AS Physics · 5 assignments</span>
            </div>
          </div>

          <div className="bj-serif" style={{ fontSize: 14, color: "var(--ink-2)", lineHeight: 1.5, textWrap: "pretty" }}>
            Recurring weak area: free-body diagrams. Strong recovery on the latest assignment — up from 45% to 78%.
          </div>

          <div className="bj-card" style={{ padding: 16 }}>
            <div className="bj-row" style={{ justifyContent: "space-between", marginBottom: 4 }}>
              <span className="bj-serif" style={{ fontSize: 18, fontWeight: 500 }}>78%</span>
              <Pill tone="sage">+33 pts</Pill>
            </div>
            <span style={{ fontSize: 11, color: "var(--ink-3)" }}>Latest · Forces & Motion</span>
            <div style={{ marginTop: 14 }}>
              <Sparkline data={[
                { x: "Apr 5",  y: 0.42 },
                { x: "Apr 19", y: 0.50 },
                { x: "May 3",  y: 0.55 },
                { x: "May 12", y: 0.45 },
                { x: "May 19", y: 0.78 },
              ]} width={310} height={88} tone="accent" />
            </div>
          </div>

          <MobSection kicker="Repeated weak areas" title="3 patterns">
            <div className="bj-col" style={{ gap: 0, border: "1px solid var(--hairline)", borderRadius: 10, overflow: "hidden", background: "var(--surface)" }}>
              {[
                { t: "Free-body diagrams", r: "Missing reaction pairs", c: 3 },
                { t: "Moments",            r: "Missing units",          c: 2 },
                { t: "Sig figs",           r: "Inconsistent rounding",  c: 2 },
              ].map((w, i, arr) => (
                <div key={i} className="bj-row" style={{ padding: "12px 14px", gap: 10, borderBottom: i < arr.length - 1 ? "1px solid var(--hairline)" : "none" }}>
                  <div className="bj-col" style={{ flex: 1, gap: 2 }}>
                    <span className="bj-serif" style={{ fontSize: 14, fontWeight: 500 }}>{w.t}</span>
                    <span style={{ fontSize: 11, color: "var(--ink-3)" }}>{w.r}</span>
                  </div>
                  <Pill tone="clay">{w.c}x</Pill>
                </div>
              ))}
            </div>
          </MobSection>
        </div>
      </div>
    </IOSDevice>
  );
}

// ─── iOS — Full Results (compact) ───────────────────────────────────
function IOSFullResults() {
  const rows = [
    { n: "Ayesha R.",  m: "37/40", tone: "sage" },
    { n: "Tahsin K.",  m: "32/40", tone: "ink"  },
    { n: "Rafiq A.",   m: "27/40", tone: "ink"  },
    { n: "Nadia H.",   m: "31/40", tone: "sage" },
    { n: "Maya B.",    m: "24/40", tone: "straw" },
    { n: "Lubna A.",   m: "20/40", tone: "straw" },
    { n: "Zayd C.",    m: "11/40", tone: "clay" },
    { n: "Faiza A.",   m: "5/40",  tone: "clay" },
    { n: "Imran K.",   m: "—",     tone: null,  state: "Missed" },
    { n: "Sara I.",    m: "UR",    tone: null,  state: "Input" },
  ];
  return (
    <IOSDevice title={null}>
      <div className="bj" style={{ minHeight: "100%", background: "var(--bg)", paddingBottom: 32 }}>
        <div className="bj-row" style={{ padding: "8px 16px 12px", justifyContent: "space-between", alignItems: "center" }}>
          <span style={{ fontSize: 16, color: "var(--accent)" }}>‹ Diagnosis</span>
          <span style={{ fontSize: 13, color: "var(--ink)", fontWeight: 500 }}>Full Results</span>
          <span style={{ fontSize: 13, color: "var(--accent)" }}>Filter</span>
        </div>

        <div className="bj-col" style={{ padding: "0 16px", gap: 14 }}>
          <div className="bj-row" style={{ justifyContent: "space-between", padding: "8px 0" }}>
            <span style={{ fontSize: 11, letterSpacing: 0.08, textTransform: "uppercase", color: "var(--ink-3)", fontWeight: 500 }}>Mechanics</span>
            <span className="bj-mono" style={{ fontSize: 11, color: "var(--ink-3)" }}>31 of 38 · avg 26/40</span>
          </div>

          <div className="bj-card" style={{ padding: 0 }}>
            {rows.map((r, i) => (
              <div key={i} className="bj-row" style={{
                padding: "12px 14px", gap: 12,
                borderBottom: i < rows.length - 1 ? "1px solid var(--hairline)" : "none",
                background: r.state === "Missed" ? "oklch(0.985 0.012 28)" : "transparent",
              }}>
                <Initials name={r.n} size={28} tone={r.tone === "clay" ? "clay" : "ink"} />
                <span style={{ flex: 1, fontSize: 13 }}>{r.n}</span>
                {r.state ? (
                  <Pill tone={r.state === "Input" ? "straw" : "clay"}>{r.state}</Pill>
                ) : (
                  <span className="bj-serif bj-num" style={{ fontSize: 14, color: `var(--${r.tone})` }}>{r.m}</span>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </IOSDevice>
  );
}

// ─── Android — Home (Material) ───────────────────────────────────────
function AndroidHome() {
  return (
    <AndroidDevice title="Bujhchi" large={false}>
      <div className="bj" style={{ minHeight: "100%", background: "var(--bg)", paddingBottom: 24 }}>
        <div className="bj-col" style={{ padding: "8px 16px 0", gap: 20 }}>
          <div className="bj-col" style={{ gap: 4 }}>
            <span style={{ fontSize: 11, color: "var(--ink-3)" }}>Tuesday, 19 May</span>
            <h1 className="bj-serif" style={{ fontSize: 26, fontWeight: 400 }}>Good morning, Tahmid.</h1>
          </div>

          <div className="bj-row" style={{
            padding: 12, borderRadius: 14, gap: 10,
            background: "oklch(0.97 0.025 75)",
            border: "1px solid oklch(0.86 0.06 75)",
          }}>
            <div style={{ width: 6, height: 6, borderRadius: 999, background: "var(--straw)", marginTop: 6 }} />
            <div className="bj-col" style={{ flex: 1, gap: 4 }}>
              <span style={{ fontSize: 12, fontWeight: 500 }}>A2 Physics held · needs 42 more checks</span>
              <Btn kind="primary" size="sm" style={{ marginTop: 6, padding: "5px 12px", fontSize: 12, alignSelf: "flex-start" }}>Top up</Btn>
            </div>
          </div>

          <MobSection kicker="To read" title="Latest reports">
            {[
              { b: "AS Physics", t: "Mechanics — Forces & Motion", line: "14 students lost marks on units.", marks: "26/40", tone: "clay" },
              { b: "O-Level Physics", t: "Thermal Physics", line: "Convection often missing density argument.", marks: "18/30", tone: "straw" },
            ].map((r, i) => (
              <div key={i} className="bj-row" style={{
                padding: 14, gap: 12,
                background: "var(--surface)", border: "1px solid var(--hairline)",
                borderRadius: 14, alignItems: "flex-start",
              }}>
                <MarkBadge value={r.marks.split("/")[0]} max={r.marks.split("/")[1]} tone={r.tone} size={48} />
                <div className="bj-col" style={{ flex: 1, gap: 4 }}>
                  <span style={{ fontSize: 11, color: "var(--ink-3)" }}>{r.b}</span>
                  <span className="bj-serif" style={{ fontSize: 14, fontWeight: 500 }}>{r.t}</span>
                  <span className="bj-serif" style={{ fontSize: 12, color: "var(--ink-2)", lineHeight: 1.4 }}>{r.line}</span>
                </div>
              </div>
            ))}
          </MobSection>

          <MobSection kicker="Batches" title="Your classes">
            <div className="bj-col" style={{ gap: 0, borderRadius: 14, overflow: "hidden", background: "var(--surface)", border: "1px solid var(--hairline)" }}>
              {[
                { n: "AS Physics", s: "38 students · Sat 4 PM", dot: "clay" },
                { n: "A2 Physics", s: "24 students · Sun 6 PM", dot: "straw" },
                { n: "O-Level", s: "41 students · Fri 3 PM", dot: null },
              ].map((b, i, arr) => (
                <div key={i} className="bj-row" style={{
                  padding: "14px 14px", gap: 10,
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

        <div style={{
          position: "absolute", right: 20, bottom: 92,
          width: 56, height: 56, borderRadius: 16,
          background: "var(--ink)", color: "var(--bg)",
          display: "grid", placeItems: "center", fontSize: 26,
          boxShadow: "0 6px 18px oklch(0.22 0.008 80 / 0.18)",
        }}>+</div>
      </div>
    </AndroidDevice>
  );
}

// ─── Android — Top-up (bottom sheet) ────────────────────────────────
function AndroidTopUp() {
  const packs = [
    { credits: 500,   price: 1000, per: 2.00 },
    { credits: 1500,  price: 2700, per: 1.80, popular: true },
    { credits: 3000,  price: 5100, per: 1.70 },
  ];
  return (
    <AndroidDevice title="A2 Physics" large={false}>
      <div className="bj" style={{ minHeight: "100%", background: "var(--bg)", paddingBottom: 0, position: "relative" }}>
        <div style={{ height: 280, padding: "16px", opacity: 0.35 }}>
          <h2 className="bj-serif" style={{ fontSize: 20 }}>Capacitance</h2>
          <div style={{ fontSize: 11, color: "var(--ink-3)" }}>21 of 24 submitted · held</div>
        </div>
        <div style={{ position: "absolute", inset: 0, background: "oklch(0.22 0.008 80 / 0.32)" }} />

        <div style={{
          position: "absolute", bottom: 0, left: 0, right: 0,
          background: "var(--surface)",
          borderRadius: "24px 24px 0 0",
          padding: "10px 18px 24px",
          boxShadow: "0 -8px 28px oklch(0.22 0.008 80 / 0.15)",
        }}>
          <div style={{ width: 36, height: 4, borderRadius: 999, background: "var(--hairline-strong)", margin: "0 auto 16px" }} />
          <div className="bj-col" style={{ gap: 4, marginBottom: 16 }}>
            <span style={{ fontSize: 11, letterSpacing: 0.12, textTransform: "uppercase", color: "var(--ink-3)", fontWeight: 500 }}>Top up</span>
            <h2 className="bj-serif" style={{ fontSize: 20, fontWeight: 400 }}>Add answer checks</h2>
            <span style={{ fontSize: 12, color: "var(--ink-3)" }}>Capacitance needs 42 more · balance: 312</span>
          </div>

          <div className="bj-col" style={{ gap: 10 }}>
            {packs.map((p, i) => (
              <div key={i} className="bj-row" style={{
                padding: "12px 14px", borderRadius: 12, gap: 12,
                background: i === 1 ? "var(--bg-2)" : "transparent",
                border: i === 1 ? "1.5px solid var(--ink)" : "1px solid var(--hairline)",
              }}>
                <div className="bj-col" style={{ flex: 1, gap: 2 }}>
                  <div className="bj-row" style={{ gap: 8, alignItems: "baseline" }}>
                    <span className="bj-serif bj-num" style={{ fontSize: 22, fontWeight: 500 }}>{p.credits.toLocaleString()}</span>
                    <span style={{ fontSize: 11, color: "var(--ink-3)" }}>checks</span>
                    {p.popular && <Pill tone="ink" style={{ fontSize: 9 }}>Recommended</Pill>}
                  </div>
                  <span className="bj-mono" style={{ fontSize: 11, color: "var(--ink-3)" }}>৳ {p.per.toFixed(2)} / check · 90-day expiry</span>
                </div>
                <span className="bj-serif bj-num" style={{ fontSize: 16 }}>৳ {p.price.toLocaleString()}</span>
              </div>
            ))}
          </div>

          <Btn kind="primary" size="md" style={{ width: "100%", justifyContent: "center", marginTop: 18, padding: "12px 16px" }}>
            Pay ৳ 2,700
          </Btn>
        </div>
      </div>
    </AndroidDevice>
  );
}

// ─── iOS — Student Home ──────────────────────────────────────────────
function IOSStudentHome() {
  return (
    <IOSDevice title={null} dark>
      <div className="bj bj-dark" style={{ minHeight: "100%", background: "var(--bg)", paddingBottom: 32 }}>
        <div className="bj-row" style={{ padding: "8px 18px 14px", justifyContent: "space-between" }}>
          <Logo size={17} color="var(--ink)" />
          <Initials name="Nadia Hossain" size={28} />
        </div>

        <div className="bj-col" style={{ padding: "0 18px", gap: 22 }}>
          <div className="bj-col" style={{ gap: 4 }}>
            <span style={{ fontSize: 11, color: "var(--ink-3)" }}>Tue 19 May</span>
            <h1 className="bj-serif" style={{ fontSize: 22, fontWeight: 400, lineHeight: 1.2 }}>
              One assignment due Sunday.
            </h1>
          </div>

          <div style={{
            padding: 16, borderRadius: 14, gap: 12,
            background: "var(--surface)", border: "1px solid var(--hairline)",
          }}>
            <Pill tone="ghost">Mr. Tahmid · AS Physics</Pill>
            <h2 className="bj-serif" style={{ fontSize: 17, fontWeight: 500, marginTop: 8, marginBottom: 4 }}>
              Electric circuits — KVL
            </h2>
            <div style={{ fontSize: 11, color: "var(--ink-3)", marginBottom: 12 }}>5 questions · 0 answered</div>
            <ScoreBar value={0} max={5} tone="accent" />
            <Btn kind="primary" size="md" style={{
              width: "100%", justifyContent: "center", marginTop: 14,
              background: "var(--accent)", color: "var(--bg)", borderColor: "var(--accent)",
            }}>Start →</Btn>
            <div className="bj-mono" style={{ fontSize: 11, color: "var(--ink-3)", marginTop: 10, textAlign: "center" }}>
              Due Sun 25 May · 2 days 14 hrs left
            </div>
          </div>

          <MobSection kicker="Feedback ready" title="Last week">
            {[
              { t: "Mechanics — Forces & Motion", m: "31/40", pct: 78, tone: "sage" },
              { t: "Newton's laws",                m: "18/40", pct: 45, tone: "clay" },
            ].map((r, i) => (
              <div key={i} className="bj-row" style={{
                padding: 14, gap: 12,
                background: "var(--surface)", border: "1px solid var(--hairline)", borderRadius: 12,
              }}>
                <MarkBadge value={r.m.split("/")[0]} max={r.m.split("/")[1]} tone={r.tone} size={44} />
                <div className="bj-col" style={{ flex: 1, gap: 2 }}>
                  <span className="bj-serif" style={{ fontSize: 14, fontWeight: 500 }}>{r.t}</span>
                  <span style={{ fontSize: 11, color: "var(--ink-3)" }}>{r.pct}% · 1 weak area</span>
                </div>
                <span style={{ color: "var(--accent)", fontSize: 12 }}>Read</span>
              </div>
            ))}
          </MobSection>

          <div style={{
            padding: 16, borderRadius: 14, position: "relative",
            background: "linear-gradient(135deg, oklch(0.26 0.04 78), oklch(0.22 0.02 78))",
            border: "1px solid oklch(0.35 0.05 78)",
          }}>
            <Pill tone="ghost" style={{ background: "oklch(0.34 0.05 78)", color: "var(--accent)", border: "none" }}>Coming Aug 15</Pill>
            <h3 className="bj-serif" style={{ fontSize: 17, fontWeight: 500, marginTop: 10 }}>
              Practice past papers on your own.
            </h3>
            <div className="bj-serif" style={{ fontSize: 12, color: "var(--ink-2)", marginTop: 6, lineHeight: 1.45 }}>
              Upload any paper. Get marked instantly per question.
            </div>
            <Btn kind="primary" size="sm" style={{
              marginTop: 12,
              background: "var(--accent)", color: "var(--bg)", borderColor: "var(--accent)",
              fontSize: 12, padding: "6px 14px",
            }}>Notify me</Btn>
          </div>
        </div>
      </div>
    </IOSDevice>
  );
}

// ─── iOS — Take assignment (camera-first) ────────────────────────────
function IOSStudentTake() {
  return (
    <IOSDevice title={null} dark>
      <div className="bj bj-dark" style={{ minHeight: "100%", background: "var(--bg)" }}>
        <div className="bj-row" style={{ padding: "8px 16px 14px", justifyContent: "space-between", alignItems: "center" }}>
          <span style={{ fontSize: 16, color: "var(--accent)" }}>‹ Exit</span>
          <div className="bj-col" style={{ alignItems: "center", gap: 0, lineHeight: 1.1 }}>
            <span className="bj-mono" style={{ fontSize: 11, color: "var(--ink-3)" }}>Q 3 of 5</span>
            <ScoreBar value={2} max={5} tone="accent" width={80} height={3} />
          </div>
          <span style={{ fontSize: 13, color: "var(--ink-3)" }}>···</span>
        </div>

        <div className="bj-col" style={{ padding: "0 18px", gap: 18 }}>
          <div className="bj-col" style={{ gap: 8 }}>
            <div className="bj-row" style={{ gap: 6 }}>
              <Pill tone="ghost">Q3 · Moments</Pill>
              <Pill tone="ghost">3 marks</Pill>
            </div>
            <h1 className="bj-serif" style={{ fontSize: 17, fontWeight: 500, lineHeight: 1.4 }}>
              A 6.0 m beam pivots at A. A 40 N force acts perpendicular to the beam at 0.6 m from A.
            </h1>
            <div className="bj-serif" style={{ fontSize: 14, color: "var(--ink-2)", lineHeight: 1.5 }}>
              Calculate the moment about A and state its direction.
            </div>
          </div>

          <div className="bj-col" style={{ gap: 10 }}>
            <span style={{ fontSize: 11, letterSpacing: 0.12, textTransform: "uppercase", color: "var(--ink-3)", fontWeight: 500 }}>Your answer · 1 photo</span>
            <AnswerPhoto label="IMG_4128" w="100%" h={210} />
            <div style={{
              padding: 14, borderRadius: 12,
              border: "1.5px dashed var(--hairline-strong)",
              background: "var(--bg-2)",
              display: "flex", justifyContent: "center", alignItems: "center", gap: 10,
            }}>
              <div style={{ width: 28, height: 28, borderRadius: 999, border: "1.5px solid var(--accent)", display: "grid", placeItems: "center", color: "var(--accent)", fontSize: 16 }}>+</div>
              <span style={{ fontSize: 13, color: "var(--ink-2)" }}>Add another photo</span>
            </div>
          </div>

          <div className="bj-row" style={{ gap: 10, marginTop: 8 }}>
            <Btn kind="ghost" size="md" style={{ flex: 1, justifyContent: "center", borderColor: "var(--hairline-strong)" }}>
              Library
            </Btn>
            <Btn kind="primary" size="md" style={{
              flex: 2, justifyContent: "center",
              background: "var(--accent)", color: "var(--bg)", borderColor: "var(--accent)",
            }}>Take photo</Btn>
          </div>

          <div className="bj-row bj-hair-t" style={{ paddingTop: 16, marginTop: 8, justifyContent: "space-between" }}>
            <Btn kind="ghost" size="md" style={{ borderColor: "var(--hairline-strong)" }}>← Q2</Btn>
            <Btn kind="primary" size="md" style={{
              background: "var(--accent)", color: "var(--bg)", borderColor: "var(--accent)",
            }}>Save Q3 →</Btn>
          </div>
        </div>
      </div>
    </IOSDevice>
  );
}

// ─── iOS — Student Feedback ──────────────────────────────────────────
function IOSStudentFeedback() {
  return (
    <IOSDevice title={null} dark>
      <div className="bj bj-dark" style={{ minHeight: "100%", background: "var(--bg)", paddingBottom: 32 }}>
        <div className="bj-row" style={{ padding: "8px 16px 14px", justifyContent: "space-between" }}>
          <span style={{ fontSize: 16, color: "var(--accent)" }}>‹ Back</span>
          <span style={{ fontSize: 13, color: "var(--ink-3)" }}>Share</span>
        </div>

        <div className="bj-col" style={{ padding: "0 18px", gap: 22 }}>
          <Pill tone="ghost">AS Physics · Mr. Tahmid</Pill>

          <div className="bj-row" style={{ gap: 18, alignItems: "center", padding: "14px 0", borderBottom: "1px solid var(--hairline)" }}>
            <Ring value={31} max={40} size={84} thickness={5} tone="sage"
              label={<><span className="bj-serif bj-num" style={{ fontSize: 22 }}>31</span><span style={{ fontSize: 10, color: "var(--ink-3)" }}>/40</span></>} />
            <div className="bj-col" style={{ flex: 1, gap: 4 }}>
              <h1 className="bj-serif" style={{ fontSize: 18, fontWeight: 500 }}>Forces & Motion</h1>
              <div className="bj-serif" style={{ fontSize: 13, color: "var(--ink-2)", lineHeight: 1.4 }}>
                Strong work. Lost marks were on final-answer details — units, mostly.
              </div>
            </div>
          </div>

          <MobSection kicker="By question" title="5 of 5 answered">
            <div className="bj-col" style={{ gap: 0, borderRadius: 10, overflow: "hidden", background: "var(--surface)", border: "1px solid var(--hairline)" }}>
              {[
                { n: "Q1", t: "Kinematics",      m: "6/6", tone: "sage" },
                { n: "Q2", t: "Newton's laws",   m: "8/8", tone: "sage" },
                { n: "Q3", t: "Moments",         m: "5/9", tone: "clay" },
                { n: "Q4", t: "Work · Energy",   m: "7/9", tone: "straw" },
                { n: "Q5", t: "Momentum",        m: "5/8", tone: "straw" },
              ].map((q, i, arr) => (
                <div key={i} className="bj-row" style={{
                  padding: "12px 14px", gap: 10,
                  borderBottom: i < arr.length - 1 ? "1px solid var(--hairline)" : "none",
                }}>
                  <span className="bj-mono" style={{ fontSize: 12, color: "var(--ink-3)", minWidth: 22 }}>{q.n}</span>
                  <span style={{ flex: 1, fontSize: 13 }}>{q.t}</span>
                  <span className="bj-serif bj-num" style={{ fontSize: 13, color: `var(--${q.tone})` }}>{q.m}</span>
                  <span style={{ color: "var(--ink-3)" }}>›</span>
                </div>
              ))}
            </div>
          </MobSection>

          <div style={{ padding: 14, borderRadius: 10, background: "oklch(0.30 0.06 78 / 0.3)", borderLeft: "2px solid var(--accent)" }}>
            <div style={{ fontSize: 10, letterSpacing: 0.14, textTransform: "uppercase", color: "var(--accent)", fontWeight: 500, marginBottom: 4 }}>What to fix next</div>
            <div className="bj-serif" style={{ fontSize: 13, color: "var(--ink)", lineHeight: 1.5 }}>
              Always include the unit on final answers. This came up twice — fix it for free marks next time.
            </div>
          </div>
        </div>
      </div>
    </IOSDevice>
  );
}

// ─── iOS — Practice paywall ──────────────────────────────────────────
function IOSPracticeShop() {
  const [pick, setPick] = React.useState(1);
  const packs = [
    { papers: 3,  price: 399, per: 133 },
    { papers: 5,  price: 599, per: 120, popular: true },
    { papers: 10, price: 999, per: 100 },
  ];
  return (
    <IOSDevice title={null} dark>
      <div className="bj bj-dark" style={{ minHeight: "100%", background: "var(--bg)", paddingBottom: 32 }}>
        <div className="bj-row" style={{ padding: "8px 16px 14px", justifyContent: "space-between" }}>
          <span style={{ fontSize: 16, color: "var(--accent)" }}>‹</span>
          <span style={{ fontSize: 13, fontWeight: 500 }}>Practice papers</span>
          <span style={{ fontSize: 13, color: "var(--ink-3)" }}>?</span>
        </div>

        <div className="bj-col" style={{ padding: "0 18px", gap: 18 }}>
          <Pill tone="ghost">Available Aug 15</Pill>
          <h1 className="bj-serif" style={{ fontSize: 22, fontWeight: 400, lineHeight: 1.2 }}>
            Upload a paper. Get marked instantly.
          </h1>
          <div className="bj-serif" style={{ fontSize: 13, color: "var(--ink-2)", lineHeight: 1.5 }}>
            One paper = one unlock. Once unlocked, it's yours forever for revision.
          </div>

          <div className="bj-col" style={{ gap: 10, marginTop: 4 }}>
            {packs.map((p, i) => (
              <button key={i} onClick={() => setPick(i)} style={{
                padding: 16, textAlign: "left",
                background: pick === i ? "var(--surface)" : "var(--bg-2)",
                border: pick === i ? "1.5px solid var(--accent)" : "1px solid var(--hairline)",
                borderRadius: 12, cursor: "pointer", position: "relative",
                color: "inherit", fontFamily: "inherit",
              }}>
                {p.popular && <div style={{ position: "absolute", top: -8, right: 16, padding: "2px 8px", background: "var(--accent)", color: "var(--bg)", borderRadius: 999, fontSize: 9, letterSpacing: 0.08, textTransform: "uppercase", fontWeight: 600 }}>Most popular</div>}
                <div className="bj-row" style={{ justifyContent: "space-between", alignItems: "baseline" }}>
                  <div className="bj-col" style={{ gap: 2 }}>
                    <span className="bj-serif bj-num" style={{ fontSize: 22, fontWeight: 500 }}>{p.papers} papers</span>
                    <span className="bj-mono" style={{ fontSize: 11, color: "var(--ink-3)" }}>৳ {p.per} / paper</span>
                  </div>
                  <span className="bj-serif bj-num" style={{ fontSize: 22, color: "var(--accent)" }}>৳ {p.price}</span>
                </div>
              </button>
            ))}
          </div>

          <Btn kind="primary" size="md" style={{
            width: "100%", justifyContent: "center", marginTop: 8,
            background: "var(--accent)", color: "var(--bg)", borderColor: "var(--accent)",
          }}>Buy 5 papers · ৳ 599</Btn>
          <Btn kind="ghost" size="sm" style={{ width: "100%", justifyContent: "center", borderColor: "var(--hairline-strong)" }}>
            Try 2 questions free
          </Btn>

          <div style={{ fontSize: 11, color: "var(--ink-3)", textAlign: "center", marginTop: 4, lineHeight: 1.5 }}>
            Unused papers expire 30 days after purchase. Started papers are yours forever.
          </div>
        </div>
      </div>
    </IOSDevice>
  );
}

// ─── Android — Student Home ──────────────────────────────────────────
function AndroidStudentHome() {
  return (
    <AndroidDevice title={null} large={false}>
      <div className="bj bj-dark" style={{ minHeight: "100%", background: "var(--bg)", paddingBottom: 64 }}>
        <div className="bj-row" style={{ padding: "8px 16px 4px", justifyContent: "space-between" }}>
          <Logo size={17} color="var(--ink)" />
          <Initials name="Nadia Hossain" size={28} />
        </div>

        <div className="bj-col" style={{ padding: "8px 16px 0", gap: 20 }}>
          <div className="bj-col" style={{ gap: 4 }}>
            <span style={{ fontSize: 11, color: "var(--ink-3)" }}>Tue 19 May</span>
            <h1 className="bj-serif" style={{ fontSize: 24, fontWeight: 400, lineHeight: 1.2 }}>
              One assignment due Sunday.
            </h1>
          </div>

          <div style={{
            padding: 16, borderRadius: 16, gap: 12,
            background: "var(--surface)", border: "1px solid var(--hairline)",
          }}>
            <Pill tone="ghost">Mr. Tahmid · AS Physics</Pill>
            <h2 className="bj-serif" style={{ fontSize: 18, fontWeight: 500, marginTop: 8, marginBottom: 6 }}>
              Electric circuits — KVL
            </h2>
            <div style={{ fontSize: 11, color: "var(--ink-3)", marginBottom: 12 }}>5 questions · Due Sun · 2d 14h</div>
            <ScoreBar value={0} max={5} tone="accent" />
            <Btn kind="primary" size="md" style={{
              width: "100%", justifyContent: "center", marginTop: 14,
              background: "var(--accent)", color: "var(--bg)", borderColor: "var(--accent)",
            }}>Start →</Btn>
          </div>

          <MobSection kicker="Feedback ready" title="2 reports">
            {[
              { t: "Mechanics — Forces & Motion", m: "31/40", pct: 78, tone: "sage" },
              { t: "Newton's laws",                m: "18/40", pct: 45, tone: "clay" },
            ].map((r, i) => (
              <div key={i} className="bj-row" style={{
                padding: 14, gap: 12,
                background: "var(--surface)", border: "1px solid var(--hairline)", borderRadius: 14,
              }}>
                <MarkBadge value={r.m.split("/")[0]} max={r.m.split("/")[1]} tone={r.tone} size={48} />
                <div className="bj-col" style={{ flex: 1, gap: 2 }}>
                  <span className="bj-serif" style={{ fontSize: 14, fontWeight: 500 }}>{r.t}</span>
                  <span style={{ fontSize: 11, color: "var(--ink-3)" }}>{r.pct}%</span>
                </div>
                <span style={{ color: "var(--accent)", fontSize: 12 }}>Open</span>
              </div>
            ))}
          </MobSection>
        </div>

        <div style={{
          position: "absolute", bottom: 24, left: 0, right: 0,
          paddingTop: 10, paddingBottom: 10,
          background: "var(--surface)", borderTop: "1px solid var(--hairline)",
          display: "grid", gridTemplateColumns: "repeat(4, 1fr)",
        }}>
          {[
            { l: "Home", on: true },
            { l: "Practice", on: false },
            { l: "Library", on: false },
            { l: "Profile", on: false },
          ].map((t, i) => (
            <div key={i} className="bj-col" style={{ alignItems: "center", gap: 4 }}>
              <span style={{ width: 16, height: 16, borderRadius: 4, background: t.on ? "var(--accent)" : "var(--hairline-strong)" }} />
              <span style={{ fontSize: 10, color: t.on ? "var(--ink)" : "var(--ink-3)" }}>{t.l}</span>
            </div>
          ))}
        </div>
      </div>
    </AndroidDevice>
  );
}

// ─── Android — Self-practice instant feedback ────────────────────────
function AndroidSelfPractice() {
  return (
    <AndroidDevice title="9702/22 · ON 2023" large={false}>
      <div className="bj bj-dark" style={{ minHeight: "100%", background: "var(--bg)", paddingBottom: 24 }}>
        <div className="bj-col" style={{ padding: "8px 16px 0", gap: 16 }}>
          <div className="bj-row" style={{ justifyContent: "space-between" }}>
            <Pill tone="sage">Marked just now</Pill>
            <span className="bj-mono" style={{ fontSize: 11, color: "var(--ink-3)" }}>Q 3 of 8</span>
          </div>

          <div className="bj-row" style={{ gap: 16, alignItems: "center", padding: "16px 0", borderBottom: "1px solid var(--hairline)" }}>
            <MarkBadge value={2} max={3} tone="straw" size={56} />
            <div className="bj-col" style={{ flex: 1, gap: 4 }}>
              <h1 className="bj-serif" style={{ fontSize: 18, fontWeight: 500 }}>Almost full marks.</h1>
              <div className="bj-serif" style={{ fontSize: 12, color: "var(--ink-2)", lineHeight: 1.4 }}>
                Method right · final unit missing
              </div>
            </div>
          </div>

          <AnswerPhoto label="Your answer" w="100%" h={140} />

          <div className="bj-col" style={{ gap: 8 }}>
            <span style={{ fontSize: 10, letterSpacing: 0.14, textTransform: "uppercase", color: "var(--ink-3)", fontWeight: 500 }}>Subparts</span>
            {[
              { l: "Identifies pivot",          m: "1/1", tone: "sage" },
              { l: "F x d correctly",            m: "1/1", tone: "sage" },
              { l: "Final answer with unit",    m: "0/1", tone: "clay" },
            ].map((r, i) => (
              <div key={i} className="bj-row" style={{ gap: 10, padding: "8px 0" }}>
                <span className={`bj-dot ${r.tone}`} style={{ marginTop: 6 }} />
                <span style={{ flex: 1, fontSize: 13, color: "var(--ink-2)" }}>{r.l}</span>
                <span className="bj-serif bj-num" style={{ fontSize: 13, color: r.tone === "clay" ? "var(--clay)" : "var(--sage)" }}>{r.m}</span>
              </div>
            ))}
          </div>

          <div style={{ padding: 14, borderRadius: 12, background: "oklch(0.30 0.06 78 / 0.3)", borderLeft: "2px solid var(--accent)" }}>
            <div style={{ fontSize: 10, letterSpacing: 0.14, textTransform: "uppercase", color: "var(--accent)", fontWeight: 500, marginBottom: 4 }}>Examiner expects</div>
            <div className="bj-serif" style={{ fontSize: 13, lineHeight: 1.5 }}>
              <strong>24 N m</strong> — unit always required for moments. Marks deducted without it.
            </div>
          </div>

          <Btn kind="primary" size="md" style={{
            width: "100%", justifyContent: "center", marginTop: 6,
            background: "var(--accent)", color: "var(--bg)", borderColor: "var(--accent)",
          }}>Continue to Q4 →</Btn>
        </div>
      </div>
    </AndroidDevice>
  );
}

Object.assign(window, {
  IOSStudentProgress, IOSFullResults, AndroidHome, AndroidTopUp,
  IOSStudentHome, IOSStudentTake, IOSStudentFeedback, IOSPracticeShop,
  AndroidStudentHome, AndroidSelfPractice,
});
