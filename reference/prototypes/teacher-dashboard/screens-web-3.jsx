// Bujhchi — Web screens, part 3: Batch Progress + Full Results

// ─── Batch Progress (longitudinal) ────────────────────────────────────
function WebBatchProgress() {
  const assignments = [
    { t: "Forces & Motion",     d: "May 19", avg: 65, sub: 31, miss: 6, w: "Units missing", n: 14 },
    { t: "Newton's laws",       d: "May 12", avg: 58, sub: 33, miss: 4, w: "Reaction pairs", n: 11 },
    { t: "Kinematics 2D",       d: "May 3",  avg: 62, sub: 34, miss: 3, w: "Vector components", n: 9 },
    { t: "Kinematics 1D",       d: "Apr 19", avg: 67, sub: 35, miss: 2, w: "Sig figs", n: 7 },
    { t: "Vectors & Scalars",   d: "Apr 5",  avg: 60, sub: 30, miss: 7, w: "Definitions", n: 12 },
  ];
  const recurring = [
    { topic: "Missing units in final answer", appearances: 4, lastSeen: "May 19", students: 23 },
    { topic: "Free-body diagrams incomplete", appearances: 3, lastSeen: "May 12", students: 17 },
    { topic: "Sig figs inconsistent",          appearances: 3, lastSeen: "May 19", students: 12 },
    { topic: "Vector direction lost",          appearances: 2, lastSeen: "May 19", students: 9 },
  ];

  return (
    <div className="bj" style={{ width: 1320, height: 980, display: "flex", flexDirection: "column" }}>
      <WebTopBar />
      <main style={{ flex: 1, padding: "26px 56px 40px", overflow: "hidden" }}>
        <div className="bj-row" style={{ justifyContent: "space-between", marginBottom: 24 }}>
          <Crumbs items={["AS Physics", "Batch progress"]} />
          <div className="bj-row" style={{ gap: 22, fontSize: 13 }}>
            <span style={{ color: "var(--ink-3)" }}>Overview</span>
            <span style={{ color: "var(--ink)", borderBottom: "1.5px solid var(--ink)", paddingBottom: 6, fontWeight: 500 }}>Batch progress</span>
            <span style={{ color: "var(--ink-3)" }}>Students</span>
            <span style={{ color: "var(--ink-3)" }}>Assignments</span>
            <span style={{ color: "var(--ink-3)" }}>Settings</span>
          </div>
        </div>

        {/* Batch head */}
        <div className="bj-row" style={{ justifyContent: "space-between", alignItems: "flex-end", marginBottom: 30, paddingBottom: 24, borderBottom: "1px solid var(--hairline)" }}>
          <div className="bj-col" style={{ gap: 8, maxWidth: 700 }}>
            <Pill tone="ink">CIE 9702 · AS Physics</Pill>
            <h1 className="bj-serif" style={{ fontSize: 30, fontWeight: 400 }}>Saturday 4 PM batch</h1>
            <div className="bj-serif" style={{ fontSize: 15, color: "var(--ink-2)", lineHeight: 1.45, textWrap: "pretty" }}>
              Across five assignments, this batch keeps losing marks on final-answer details — especially units. Newton's laws was the only dip; the batch recovered on the latest assignment.
            </div>
          </div>
          <div className="bj-row" style={{ gap: 32, alignItems: "flex-end" }}>
            <div className="bj-col" style={{ alignItems: "flex-end", gap: 2 }}>
              <span className="bj-serif bj-num" style={{ fontSize: 28, fontWeight: 400 }}>38</span>
              <span style={{ fontSize: 11, color: "var(--ink-3)" }}>Students</span>
            </div>
            <div className="bj-col" style={{ alignItems: "flex-end", gap: 2 }}>
              <span className="bj-serif bj-num" style={{ fontSize: 28, fontWeight: 400 }}>5</span>
              <span style={{ fontSize: 11, color: "var(--ink-3)" }}>Assignments</span>
            </div>
            <div className="bj-col" style={{ alignItems: "flex-end", gap: 2 }}>
              <span className="bj-serif bj-num" style={{ fontSize: 28, fontWeight: 400 }}>62%</span>
              <span style={{ fontSize: 11, color: "var(--ink-3)" }}>Batch average</span>
            </div>
          </div>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr", gap: 36 }}>
          {/* Left — recurring weak areas */}
          <section>
            <SectionHead kicker="Recurring weak areas" title="Patterns repeating across assignments" hint="A pattern needs to appear in 2+ assignments" />
            <div className="bj-col" style={{ gap: 14 }}>
              {recurring.map((r, i) => (
                <div key={i} className="bj-card" style={{ padding: 18 }}>
                  <div className="bj-row" style={{ justifyContent: "space-between", marginBottom: 12 }}>
                    <div className="bj-col" style={{ gap: 4 }}>
                      <span className="bj-serif" style={{ fontSize: 17, fontWeight: 500 }}>{r.topic}</span>
                      <span style={{ fontSize: 11, color: "var(--ink-3)" }}>
                        Last seen <span className="bj-mono" style={{ color: "var(--ink-2)" }}>{r.lastSeen}</span>
                        {" · "}{r.students} students affected in total
                      </span>
                    </div>
                    <Pill tone="clay">{r.appearances} assignments</Pill>
                  </div>
                  {/* Per-assignment timeline */}
                  <div className="bj-row" style={{ gap: 4, marginBottom: 6 }}>
                    {assignments.slice().reverse().map((a, j) => {
                      const present = (i === 0 && [0,1,3,4].includes(j))
                                   || (i === 1 && [0,1,2].includes(j))
                                   || (i === 2 && [0,2,4].includes(j))
                                   || (i === 3 && [0,2].includes(j));
                      return (
                        <div key={j} style={{ flex: 1 }}>
                          <div style={{
                            height: 18, borderRadius: 3,
                            background: present ? "var(--clay)" : "var(--surface-2)",
                            border: present ? "1px solid var(--clay)" : "1px solid var(--hairline)",
                            opacity: present ? 1 : 0.6,
                          }} />
                        </div>
                      );
                    })}
                  </div>
                  <div className="bj-row" style={{ gap: 4 }}>
                    {assignments.slice().reverse().map((a, j) => (
                      <span key={j} style={{ flex: 1, fontFamily: "var(--mono)", fontSize: 9, color: "var(--ink-3)", textAlign: "center" }}>{a.d}</span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Right — assignment list & completion */}
          <section className="bj-col" style={{ gap: 28 }}>
            <div>
              <SectionHead kicker="Assignment history" title="Five assignments · ordered" />
              <div className="bj-card" style={{ padding: 0 }}>
                {assignments.map((a, i) => (
                  <div key={i} className="bj-row" style={{
                    padding: "14px 16px", gap: 12,
                    borderBottom: i < assignments.length - 1 ? "1px solid var(--hairline)" : "none",
                  }}>
                    <div className="bj-col" style={{ flex: 1, gap: 2 }}>
                      <span style={{ fontSize: 13, fontWeight: 500, color: "var(--ink)" }}>{a.t}</span>
                      <span style={{ fontSize: 11, color: "var(--ink-3)" }}>
                        Top loss: <span style={{ color: "var(--ink-2)" }}>{a.w}</span> · {a.n} students
                      </span>
                    </div>
                    <div className="bj-col" style={{ alignItems: "flex-end", gap: 2, minWidth: 90 }}>
                      <span className="bj-serif bj-num" style={{ fontSize: 14 }}>{a.avg}%</span>
                      <span style={{ fontSize: 11, color: "var(--ink-3)" }} className="bj-num">{a.sub} sub · {a.miss} miss</span>
                    </div>
                    <span className="bj-mono" style={{ fontSize: 11, color: "var(--ink-3)", minWidth: 50, textAlign: "right" }}>{a.d}</span>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <SectionHead kicker="Completion" title="Repeated missed work" />
              <div className="bj-card" style={{ padding: 18 }}>
                {[
                  { name: "Imran Khan",   miss: 4, total: 5 },
                  { name: "Fariha Akhtar", miss: 3, total: 5 },
                  { name: "Lubna Akhtar",  miss: 2, total: 5 },
                ].map((s, i, arr) => (
                  <div key={i} className="bj-row" style={{ padding: "10px 0", gap: 12, borderBottom: i < arr.length - 1 ? "1px solid var(--hairline)" : "none" }}>
                    <Initials name={s.name} size={28} tone="clay" />
                    <div className="bj-col" style={{ flex: 1, gap: 2 }}>
                      <span style={{ fontSize: 13, color: "var(--ink)" }}>{s.name}</span>
                      <span style={{ fontSize: 11, color: "var(--ink-3)" }}>{s.miss} of {s.total} assignments not submitted</span>
                    </div>
                    <Btn kind="ghost" size="sm">Open</Btn>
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

// ─── Full Results (the receipt layer) ─────────────────────────────────
function WebFullResults() {
  // 12 students × 5 questions
  const Qs = [
    { n: "Q1", t: "Kinematics",      max: 6 },
    { n: "Q2", t: "Newton's laws",   max: 8 },
    { n: "Q3", t: "Moments",         max: 9 },
    { n: "Q4", t: "Work · Energy",   max: 9 },
    { n: "Q5", t: "Momentum",        max: 8 },
  ];
  const rows = [
    { name: "Ayesha Rahman",   marks: [6,8,8,7,8], status: "ok"   },
    { name: "Tahsin Karim",    marks: [5,7,7,6,7], status: "ok"   },
    { name: "Rafiq Ahmed",     marks: [4,6,6,5,6], status: "ok"   },
    { name: "Nadia Hossain",   marks: [5,5,7,7,7], status: "ok"   },
    { name: "Maya Begum",      marks: [4,6,6,5,5], status: "ok"   },
    { name: "Reza Mahmud",     marks: [5,5,5,6,4], status: "ok"   },
    { name: "Lubna Akhtar",    marks: [3,4,4,5,4], status: "blank", blanks: [0] },
    { name: "Zayd Chowdhury",  marks: [2,1,3,3,2], status: "low"  },
    { name: "Faiza Akter",     marks: [2,1,1,1,0], status: "blank", blanks: [2,3,4] },
    { name: "Imran Khan",      marks: [null,null,null,null,null], status: "missed" },
    { name: "Sara Iqbal",      marks: [3,5,null,4,null], status: "unreadable", urs: [2,4] },
    { name: "Fariha Akhtar",   marks: [null,null,null,null,null], status: "missed" },
  ];

  const totalMax = Qs.reduce((s, q) => s + q.max, 0);
  const cellSize = 44;

  function totalFor(r) {
    if (r.status === "missed") return null;
    return r.marks.reduce((s, m) => s + (m ?? 0), 0);
  }

  return (
    <div className="bj" style={{ width: 1320, height: 880, display: "flex", flexDirection: "column" }}>
      <WebTopBar />
      <main style={{ flex: 1, padding: "26px 56px 40px", overflow: "hidden" }}>
        <div className="bj-row" style={{ justifyContent: "space-between", marginBottom: 22 }}>
          <Crumbs items={["AS Physics", "Mechanics — Forces & Motion", "Full Results"]} />
          <div className="bj-row" style={{ gap: 22, fontSize: 13 }}>
            <span style={{ color: "var(--ink-3)", paddingBottom: 6 }}>Class Diagnosis</span>
            <span style={{ color: "var(--ink)", borderBottom: "1.5px solid var(--ink)", paddingBottom: 6, fontWeight: 500 }}>Full Results</span>
            <span style={{ color: "var(--ink-3)", paddingBottom: 6 }}>Per question</span>
          </div>
        </div>

        <div className="bj-row" style={{ justifyContent: "space-between", alignItems: "flex-end", marginBottom: 22 }}>
          <div className="bj-col" style={{ gap: 6 }}>
            <h1 className="bj-serif" style={{ fontSize: 24, fontWeight: 400 }}>Mechanics — Forces &amp; Motion</h1>
            <div className="bj-row" style={{ gap: 14, fontSize: 12, color: "var(--ink-3)" }}>
              <span>{BATCH}</span>
              <span>·</span>
              <span>31 of 38 submitted</span>
              <span>·</span>
              <span>Average <span className="bj-num" style={{ color: "var(--ink-2)" }}>26/40</span></span>
            </div>
          </div>
          <div className="bj-row" style={{ gap: 8 }}>
            <Btn kind="ghost" size="sm">Filter</Btn>
            <Btn kind="ghost" size="sm">Sort: low to high</Btn>
            <Btn kind="ghost" size="sm">Export</Btn>
          </div>
        </div>

        {/* Legend */}
        <div className="bj-row" style={{ gap: 18, fontSize: 11, color: "var(--ink-3)", marginBottom: 14 }}>
          <span className="bj-row" style={{ gap: 6 }}><span className="bj-dot sage" /> Full marks on the part</span>
          <span className="bj-row" style={{ gap: 6 }}><span style={{ width: 6, height: 6, background: "var(--hairline-strong)", borderRadius: 999, display: "inline-block" }} /> Partial</span>
          <span className="bj-row" style={{ gap: 6 }}><span className="bj-dot clay" /> Low</span>
          <span className="bj-row" style={{ gap: 6 }}><span className="bj-mono" style={{ color: "var(--ink-2)" }}>—</span> Missed</span>
          <span className="bj-row" style={{ gap: 6 }}><span className="bj-mono" style={{ color: "var(--straw)" }}>UR</span> Unreadable</span>
          <span className="bj-row" style={{ gap: 6 }}><span className="bj-mono" style={{ color: "var(--ink-3)" }}>BLK</span> Left blank</span>
        </div>

        {/* Table */}
        <div className="bj-card" style={{ padding: 0, overflow: "hidden" }}>
          {/* Head */}
          <div className="bj-row bj-hair-b" style={{ padding: "14px 18px", gap: 0, background: "var(--bg-2)" }}>
            <div style={{ width: 220, fontSize: 11, letterSpacing: 0.08, textTransform: "uppercase", color: "var(--ink-3)", fontWeight: 500 }}>Student</div>
            {Qs.map((q, i) => (
              <div key={i} style={{ width: cellSize + 16, textAlign: "center", fontSize: 11, color: "var(--ink-3)" }}>
                <div className="bj-mono" style={{ fontWeight: 500, color: "var(--ink-2)" }}>{q.n}</div>
                <div style={{ fontSize: 10, color: "var(--ink-3)" }}>{q.t}</div>
                <div className="bj-mono" style={{ fontSize: 10, color: "var(--ink-4)" }}>/{q.max}</div>
              </div>
            ))}
            <div style={{ flex: 1, textAlign: "right", paddingRight: 12, fontSize: 11, letterSpacing: 0.08, textTransform: "uppercase", color: "var(--ink-3)", fontWeight: 500 }}>Total</div>
            <div style={{ width: 64, textAlign: "right", fontSize: 11, letterSpacing: 0.08, textTransform: "uppercase", color: "var(--ink-3)", fontWeight: 500 }}>%</div>
          </div>

          {rows.map((r, i) => {
            const total = totalFor(r);
            const missed = r.status === "missed";
            return (
              <div key={i} className="bj-row" style={{
                padding: "10px 18px",
                borderBottom: i < rows.length - 1 ? "1px solid var(--hairline)" : "none",
                background: missed ? "oklch(0.985 0.012 28)" : "transparent",
              }}>
                <div className="bj-row" style={{ width: 220, gap: 10 }}>
                  <Initials name={r.name} size={26} tone={missed ? "clay" : r.status === "low" ? "clay" : "ink"} />
                  <span style={{ fontSize: 13, color: "var(--ink)" }}>{r.name}</span>
                </div>
                {r.marks.map((m, j) => {
                  if (missed) return (
                    <div key={j} style={{ width: cellSize + 16, textAlign: "center" }}>
                      <span className="bj-mono" style={{ color: "var(--ink-4)" }}>—</span>
                    </div>
                  );
                  if (m === null) {
                    return (
                      <div key={j} style={{ width: cellSize + 16, textAlign: "center" }}>
                        <span className="bj-mono" style={{ color: "var(--straw)", fontSize: 11 }}>UR</span>
                      </div>
                    );
                  }
                  const pct = m / Qs[j].max;
                  const isBlank = (r.blanks || []).includes(j) && m === 0;
                  const tone = isBlank ? "ink-3" : pct >= 0.85 ? "sage" : pct >= 0.4 ? "ink-2" : "clay";
                  const cellColor = tone === "sage" ? "var(--sage)" : tone === "clay" ? "var(--clay)" : tone === "ink-3" ? "var(--ink-4)" : "var(--ink)";
                  return (
                    <div key={j} style={{ width: cellSize + 16, textAlign: "center" }}>
                      {isBlank ? (
                        <span className="bj-mono" style={{ color: "var(--ink-3)", fontSize: 11 }}>BLK</span>
                      ) : (
                        <span className="bj-serif bj-num" style={{ color: cellColor, fontSize: 14, fontWeight: 500 }}>
                          {m}<span style={{ color: "var(--ink-4)", fontSize: 10, marginLeft: 1 }}>/{Qs[j].max}</span>
                        </span>
                      )}
                    </div>
                  );
                })}
                <div style={{ flex: 1, textAlign: "right", paddingRight: 12 }}>
                  {missed ? (
                    <Pill tone="clay" style={{ marginLeft: "auto" }}>Did not submit</Pill>
                  ) : (
                    <span className="bj-serif bj-num" style={{ fontSize: 16, color: "var(--ink)" }}>
                      {total}<span style={{ color: "var(--ink-4)", fontSize: 11, marginLeft: 2 }}>/{totalMax}</span>
                    </span>
                  )}
                </div>
                <div style={{ width: 64, textAlign: "right" }}>
                  {missed ? <span style={{ color: "var(--ink-4)" }}>—</span> : (
                    <span className="bj-serif bj-num" style={{ fontSize: 13, color: "var(--ink-2)" }}>{Math.round(total / totalMax * 100)}%</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div className="bj-row" style={{ marginTop: 14, padding: "0 18px", justifyContent: "space-between", fontSize: 11, color: "var(--ink-3)" }}>
          <span>Showing 12 of 38 students</span>
          <span>Class average <span className="bj-num" style={{ color: "var(--ink-2)" }}>26/40 · 65%</span></span>
        </div>
      </main>
    </div>
  );
}

Object.assign(window, { WebBatchProgress, WebFullResults });
