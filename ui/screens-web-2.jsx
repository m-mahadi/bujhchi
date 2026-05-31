// Bujhchi — Web screens, part 2: Drill-down + Student Progress

// ─── Drill-down: Weak point → affected students → evidence ──────────
function WebDrilldown() {
  const affected = [
    { name: "Zayd Chowdhury", qs: "Q3, Q5", note: "Method right, no units in 3 final answers." },
    { name: "Tahsin Karim",   qs: "Q5",     note: "Magnitude correct. Forgot N m on torque." },
    { name: "Rafiq Ahmed",    qs: "Q3, Q5", note: "Units present elsewhere, dropped under time pressure." },
    { name: "Maya Begum",     qs: "Q5",     note: "Wrote 'kg m/s' as 'kg·m'." },
    { name: "Nadia Hossain",  qs: "Q3",     note: "All steps shown. Missing unit on final torque." },
    { name: "Lubna Akhtar",   qs: "Q3, Q5", note: "Three answers numeric only." },
    { name: "Reza Mahmud",    qs: "Q5",     note: "Wrote 'Nm/s' for force." },
  ];
  return (
    <div className="bj" style={{ width: 1320, height: 900, display: "flex", flexDirection: "column" }}>
      <WebTopBar />
      <main style={{ flex: 1, padding: "22px 56px 40px", overflow: "hidden" }}>
        <div className="bj-row" style={{ justifyContent: "space-between", marginBottom: 22 }}>
          <Crumbs items={["AS Physics", "Mechanics — Forces & Motion", "Weak point", "Missing units"]} />
          <Btn kind="ghost" size="sm">← Back to diagnosis</Btn>
        </div>

        {/* Weak-point header */}
        <div className="bj-row" style={{ gap: 22, marginBottom: 28, alignItems: "flex-end" }}>
          <div className="bj-col" style={{ gap: 6, flex: 1 }}>
            <div className="bj-row" style={{ gap: 8 }}>
              <Pill tone="ink">Moments &amp; equilibrium</Pill>
              <Pill tone="clay">14 of 31 students</Pill>
              <Pill tone="ghost">Q3 &nbsp;·&nbsp; Q5</Pill>
            </div>
            <h1 className="bj-serif" style={{ fontSize: 32, fontWeight: 400 }}>Missing units in the final answer</h1>
            <div className="bj-serif" style={{ fontSize: 15, color: "var(--ink-2)", maxWidth: 740, lineHeight: 1.45 }}>
              Most had the correct calculation method and showed clean working. The marks were lost on the last step — writing the value without its unit. Pattern is concentrated in torque (Q3) and momentum (Q5).
            </div>
          </div>
          <FrequencyBar count={14} total={31} tone="clay" width={180} />
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "320px 1fr", gap: 36 }}>
          {/* Affected students list */}
          <section>
            <SectionHead kicker="Affected students" title="14 students" hint="Selected: Zayd Chowdhury" />
            <div className="bj-col" style={{ gap: 0, border: "1px solid var(--hairline)", borderRadius: 10, overflow: "hidden", background: "var(--surface)" }}>
              {affected.map((s, i) => (
                <div key={i} className="bj-row" style={{
                  padding: "12px 14px", gap: 12,
                  background: i === 0 ? "var(--accent-soft)" : "transparent",
                  borderBottom: i < affected.length - 1 ? "1px solid var(--hairline)" : "none",
                  borderLeft: i === 0 ? "2px solid var(--accent)" : "2px solid transparent",
                }}>
                  <Initials name={s.name} size={28} tone={i === 0 ? "accent" : "ink"} />
                  <div className="bj-col" style={{ flex: 1, gap: 2 }}>
                    <div className="bj-row" style={{ justifyContent: "space-between" }}>
                      <span style={{ fontSize: 13, color: "var(--ink)", fontWeight: i === 0 ? 500 : 400 }}>{s.name}</span>
                      <span className="bj-mono" style={{ fontSize: 11, color: "var(--ink-3)" }}>{s.qs}</span>
                    </div>
                    <span style={{ fontSize: 11, color: "var(--ink-3)", lineHeight: 1.35 }}>{s.note}</span>
                  </div>
                </div>
              ))}
              <div className="bj-row" style={{ padding: "10px 14px", justifyContent: "center", background: "var(--bg-2)", fontSize: 11, color: "var(--ink-3)" }}>
                + 7 more affected students
              </div>
            </div>
          </section>

          {/* Evidence — answer photo + feedback */}
          <section>
            <SectionHead
              kicker="Evidence"
              title="Zayd Chowdhury · Q3(b)"
              hint="Calculate the moment about pivot A"
              action={
                <div className="bj-row" style={{ gap: 6 }}>
                  <Btn kind="ghost" size="sm">← Q3(a)</Btn>
                  <Btn kind="ghost" size="sm">Q5(a) →</Btn>
                </div>
              }
            />

            <div className="bj-card" style={{ padding: 22 }}>
              <div style={{ display: "grid", gridTemplateColumns: "260px 1fr", gap: 22 }}>
                <div className="bj-col" style={{ gap: 8 }}>
                  <AnswerPhoto label="ANSWER · IMG_4128" w={260} h={300} />
                  <div className="bj-row" style={{ justifyContent: "space-between", fontSize: 11, color: "var(--ink-3)" }}>
                    <span className="bj-mono">submitted 11:38 AM</span>
                    <span style={{ textDecoration: "underline" }}>Open full</span>
                  </div>
                </div>

                <div className="bj-col" style={{ gap: 16 }}>
                  {/* Mark summary */}
                  <div className="bj-row" style={{ gap: 18, alignItems: "center", paddingBottom: 14, borderBottom: "1px solid var(--hairline)" }}>
                    <MarkBadge value={2} max={3} tone="clay" size={64} />
                    <div className="bj-col" style={{ gap: 4 }}>
                      <div className="bj-serif" style={{ fontSize: 18, fontWeight: 500 }}>2 of 3 marks</div>
                      <div style={{ fontSize: 12, color: "var(--ink-3)" }}>1 mark lost · final-answer unit missing</div>
                    </div>
                  </div>

                  {/* Subpart breakdown */}
                  <div className="bj-col" style={{ gap: 10 }}>
                    <div style={{ fontSize: 11, letterSpacing: 0.12, textTransform: "uppercase", color: "var(--ink-3)", fontWeight: 500 }}>
                      Subpart breakdown
                    </div>
                    {[
                      { l: "Identifies pivot and perpendicular distance", m: "1/1", tone: "sage" },
                      { l: "Calculates moment as F × d correctly",         m: "1/1", tone: "sage" },
                      { l: "States final answer with unit (N m)",          m: "0/1", tone: "clay", note: "Wrote 24 with no unit." },
                    ].map((r, i) => (
                      <div key={i} className="bj-row" style={{ gap: 12, padding: "8px 12px", border: "1px solid var(--hairline)", borderRadius: 8, background: "var(--surface)" }}>
                        <span className={`bj-dot ${r.tone}`} style={{ marginTop: 5 }} />
                        <div className="bj-col" style={{ flex: 1, gap: 2 }}>
                          <span style={{ fontSize: 13, color: "var(--ink)" }}>{r.l}</span>
                          {r.note && <span style={{ fontSize: 11, color: "var(--ink-3)" }}>{r.note}</span>}
                        </div>
                        <span className="bj-serif bj-num" style={{ fontSize: 14, color: r.tone === "clay" ? "var(--clay)" : "var(--sage)" }}>{r.m}</span>
                      </div>
                    ))}
                  </div>

                  {/* Feedback */}
                  <div className="bj-col" style={{ gap: 6, padding: 14, background: "var(--bg-2)", borderRadius: 8, borderLeft: "2px solid var(--accent)" }}>
                    <div style={{ fontSize: 11, letterSpacing: 0.12, textTransform: "uppercase", color: "var(--ink-3)", fontWeight: 500 }}>
                      Feedback shown to student
                    </div>
                    <div className="bj-serif" style={{ fontSize: 14, color: "var(--ink)", lineHeight: 1.5, textWrap: "pretty" }}>
                      Your method and calculation are correct — the moment about A is 24. The mark scheme requires the unit (N m) for the final answer. Make this a habit: every torque, force, or momentum value carries a unit until the very last line.
                    </div>
                  </div>

                  {/* Mark scheme reference */}
                  <div className="bj-row" style={{ gap: 14, padding: "10px 0", fontSize: 12, color: "var(--ink-3)" }}>
                    <div className="bj-row" style={{ gap: 6 }}>
                      <span style={{ color: "var(--ink-4)" }}>Mark scheme</span>
                      <span className="bj-mono" style={{ color: "var(--ink-2)" }}>9702/22 · Q3(b)</span>
                    </div>
                    <div style={{ color: "var(--ink-4)" }}>·</div>
                    <div>3 marks · M1 / A1 / B1</div>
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

// ─── Student Progress (per-batch) ─────────────────────────────────────
function WebStudentProgress() {
  const history = [
    { x: "Apr 5",  y: 0.42, label: "17/40", title: "Vectors & Scalars" },
    { x: "Apr 19", y: 0.50, label: "20/40", title: "Kinematics 1D" },
    { x: "May 3",  y: 0.55, label: "22/40", title: "Kinematics 2D" },
    { x: "May 12", y: 0.45, label: "18/40", title: "Newton's laws" },
    { x: "May 19", y: 0.78, label: "31/40", title: "Forces & Motion" },
  ];
  const weakRepeats = [
    { topic: "Free-body diagrams",  reason: "Missing reaction pairs", times: 3 },
    { topic: "Moments",             reason: "Missing units",          times: 2 },
    { topic: "Sig figs",            reason: "Inconsistent rounding",  times: 2 },
  ];
  return (
    <div className="bj" style={{ width: 1320, height: 980, display: "flex", flexDirection: "column" }}>
      <WebTopBar />
      <main style={{ flex: 1, padding: "26px 56px 40px", overflow: "hidden" }}>
        <div className="bj-row" style={{ justifyContent: "space-between", marginBottom: 24 }}>
          <Crumbs items={["AS Physics", "Students", "Nadia Hossain"]} />
          <div className="bj-row" style={{ gap: 8 }}>
            <Btn kind="ghost" size="sm">View in Full Results</Btn>
            <Btn kind="ghost" size="sm">Recommend practice</Btn>
          </div>
        </div>

        {/* Student head */}
        <div className="bj-row" style={{ gap: 22, alignItems: "center", marginBottom: 32, paddingBottom: 24, borderBottom: "1px solid var(--hairline)" }}>
          <Initials name="Nadia Hossain" size={72} />
          <div className="bj-col" style={{ gap: 6, flex: 1 }}>
            <h1 className="bj-serif" style={{ fontSize: 28, fontWeight: 400 }}>Nadia Hossain</h1>
            <div className="bj-row" style={{ gap: 12, fontSize: 12, color: "var(--ink-3)" }}>
              <span>AS Physics · Sat 4 PM</span>
              <span>·</span>
              <span>Joined 12 Mar</span>
              <span>·</span>
              <span>5 assignments · 0 missed</span>
            </div>
            <div className="bj-serif" style={{ fontSize: 15, color: "var(--ink-2)", maxWidth: 720, marginTop: 6, lineHeight: 1.45, textWrap: "pretty" }}>
              Recurring weak area: free-body diagrams. Strong recovery on the latest assignment — up from 45% to 78% after a noticeable dip on Newton's laws.
            </div>
          </div>
          <div className="bj-col" style={{ alignItems: "flex-end", gap: 4 }}>
            <span className="bj-serif" style={{ fontSize: 36, color: "var(--ink)", fontWeight: 400, lineHeight: 1 }}>54%</span>
            <span style={{ fontSize: 11, color: "var(--ink-3)" }}>Average across batch</span>
          </div>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1.5fr 1fr", gap: 36 }}>
          {/* Trend + assignment table */}
          <section>
            <SectionHead kicker="Trend" title="Across the last 5 assignments in this batch" />
            <div className="bj-card" style={{ padding: 22, marginBottom: 24 }}>
              <div className="bj-row" style={{ justifyContent: "space-between", marginBottom: 6 }}>
                <div className="bj-col" style={{ gap: 2 }}>
                  <span className="bj-serif" style={{ fontSize: 22, fontWeight: 500 }}>78%</span>
                  <span style={{ fontSize: 11, color: "var(--ink-3)" }}>Latest · Forces &amp; Motion</span>
                </div>
                <div className="bj-col" style={{ gap: 2, alignItems: "flex-end" }}>
                  <span className="bj-serif" style={{ fontSize: 14, color: "var(--sage)" }}>+33 pts</span>
                  <span style={{ fontSize: 11, color: "var(--ink-3)" }}>vs previous</span>
                </div>
              </div>
              <Sparkline data={history} width={540} height={120} tone="accent" />
              <div className="bj-row" style={{ justifyContent: "space-between", marginTop: 10, fontFamily: "var(--mono)", fontSize: 10, color: "var(--ink-3)" }}>
                {history.map((h, i) => <span key={i}>{h.x}</span>)}
              </div>
            </div>

            <SectionHead kicker="Assignments" title="Per-assignment record" />
            <div className="bj-card" style={{ padding: "0 0" }}>
              <div className="bj-row bj-hair-b" style={{ padding: "12px 16px", fontSize: 11, letterSpacing: 0.08, textTransform: "uppercase", color: "var(--ink-3)", fontWeight: 500 }}>
                <div style={{ flex: 1.5 }}>Assignment</div>
                <div style={{ flex: 0.7 }}>Marks</div>
                <div style={{ flex: 0.6 }}>%</div>
                <div style={{ flex: 1.4 }}>Top mark-loss reason</div>
                <div style={{ flex: 0.5, textAlign: "right" }}>Date</div>
              </div>
              {history.slice().reverse().map((h, i) => {
                const reasons = ["Units missing", "Reaction pairs missed", "Sig figs", "Direction error", "Definition incomplete"];
                return (
                  <div key={i} className="bj-row" style={{ padding: "14px 16px", borderBottom: i < history.length - 1 ? "1px solid var(--hairline)" : "none" }}>
                    <div style={{ flex: 1.5, fontSize: 13, color: "var(--ink)" }}>{h.title}</div>
                    <div style={{ flex: 0.7, fontFamily: "var(--serif)", fontVariantNumeric: "tabular-nums", fontSize: 14 }}>{h.label}</div>
                    <div style={{ flex: 0.6, fontFamily: "var(--serif)", fontVariantNumeric: "tabular-nums", fontSize: 14, color: "var(--ink-2)" }}>{Math.round(h.y * 100)}%</div>
                    <div style={{ flex: 1.4, fontSize: 12, color: "var(--ink-2)" }}>{reasons[i]}</div>
                    <div style={{ flex: 0.5, textAlign: "right", fontFamily: "var(--mono)", fontSize: 11, color: "var(--ink-3)" }}>{h.x}</div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Repeated weak areas + recent feedback */}
          <section className="bj-col" style={{ gap: 24 }}>
            <div>
              <SectionHead kicker="Repeated weak areas" title="Recurring across assignments" hint="3 or more assignments of evidence" />
              <div className="bj-card" style={{ padding: 18 }}>
                {weakRepeats.map((w, i) => (
                  <div key={i} className="bj-row" style={{ padding: "10px 0", gap: 12, borderBottom: i < weakRepeats.length - 1 ? "1px solid var(--hairline)" : "none" }}>
                    <div className="bj-col" style={{ flex: 1, gap: 2 }}>
                      <span className="bj-serif" style={{ fontSize: 14, color: "var(--ink)", fontWeight: 500 }}>{w.topic}</span>
                      <span style={{ fontSize: 11, color: "var(--ink-3)" }}>{w.reason}</span>
                    </div>
                    <Pill tone="clay">{w.times}×</Pill>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <SectionHead kicker="Most recent feedback" title="Forces & Motion · Q3(b)" />
              <div className="bj-card" style={{ padding: 18 }}>
                <div className="bj-row" style={{ gap: 12, marginBottom: 12 }}>
                  <MarkBadge value={2} max={3} tone="clay" size={48} />
                  <div className="bj-col" style={{ gap: 2 }}>
                    <span style={{ fontSize: 13, fontWeight: 500 }}>Moments about pivot A</span>
                    <span style={{ fontSize: 11, color: "var(--ink-3)" }}>Mark scheme · 9702/22 · Q3(b)</span>
                  </div>
                </div>
                <div className="bj-serif" style={{ fontSize: 13, color: "var(--ink-2)", lineHeight: 1.5, textWrap: "pretty" }}>
                  Method correct and clean. Final answer needs the unit — N m for moments. This is the second time this pattern has shown up.
                </div>
                <Btn kind="plain" size="sm" style={{ color: "var(--accent)", marginTop: 10, paddingLeft: 0 }}>Open answer →</Btn>
              </div>
            </div>

            <div>
              <SectionHead kicker="Practice" title="Recommended for Nadia" />
              <div className="bj-card" style={{ padding: 18 }}>
                <div className="bj-row" style={{ gap: 12, alignItems: "flex-start" }}>
                  <div style={{ width: 36, height: 44, borderRadius: 4, background: "var(--surface-2)", border: "1px solid var(--hairline)", display: "grid", placeItems: "center", fontFamily: "var(--mono)", fontSize: 9, color: "var(--ink-3)" }}>P2</div>
                  <div className="bj-col" style={{ flex: 1, gap: 2 }}>
                    <span style={{ fontSize: 13, fontWeight: 500 }}>CIE 9702/22 · Oct/Nov 2023</span>
                    <span style={{ fontSize: 11, color: "var(--ink-3)" }}>Focus on mechanics Q2–Q5</span>
                  </div>
                  <Pill tone="ghost">Available Aug 15</Pill>
                </div>
              </div>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}

Object.assign(window, { WebDrilldown, WebStudentProgress });
