// Bujhchi — Web screens, part 5
// Assignment creation flow · Assignment list · Per-question · Recommend practice

// ─── Assignment creation · step 1 of 4 — Upload ───────────────────────
function WebAssignCreate1() {
  return (
    <div className="bj" style={{ width: 1320, height: 820, display: "flex", flexDirection: "column" }}>
      <WebTopBar />
      <main style={{ flex: 1, padding: "26px 56px 40px", overflow: "hidden" }}>
        <div className="bj-row" style={{ justifyContent: "space-between", marginBottom: 22 }}>
          <Crumbs items={["AS Physics", "Assignments", "New assignment"]} />
          <Btn kind="ghost" size="sm">Save and exit</Btn>
        </div>

        {/* Step rail */}
        <div className="bj-row" style={{ gap: 0, marginBottom: 36, alignItems: "center" }}>
          {["Upload materials", "Confirm questions", "Preview & deadline", "Publish"].map((s, i) => (
            <React.Fragment key={i}>
              <div className="bj-row" style={{ gap: 10 }}>
                <span style={{
                  width: 22, height: 22, borderRadius: 999,
                  background: i === 0 ? "var(--ink)" : "transparent",
                  border: i === 0 ? "1px solid var(--ink)" : "1px solid var(--hairline-strong)",
                  color: i === 0 ? "var(--bg)" : "var(--ink-3)",
                  display: "grid", placeItems: "center", fontSize: 11, fontWeight: 600,
                }}>{i + 1}</span>
                <span style={{ fontSize: 13, color: i === 0 ? "var(--ink)" : "var(--ink-3)", fontWeight: i === 0 ? 500 : 400 }}>{s}</span>
              </div>
              {i < 3 && <div style={{ flex: 1, height: 1, background: "var(--hairline)", margin: "0 16px" }} />}
            </React.Fragment>
          ))}
        </div>

        <h1 className="bj-serif" style={{ fontSize: 28, fontWeight: 400, marginBottom: 8 }}>Upload your materials</h1>
        <div className="bj-serif" style={{ fontSize: 15, color: "var(--ink-2)", marginBottom: 32, maxWidth: 640, lineHeight: 1.45 }}>
          Drop in the topic-wise question paper and the matching mark scheme.
          Bujhchi will extract questions and subparts so you can choose what to assign.
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 22 }}>
          {/* QP */}
          <div className="bj-col" style={{ gap: 14 }}>
            <div className="bj-row" style={{ justifyContent: "space-between" }}>
              <span style={{ fontSize: 13, fontWeight: 500 }}>Question paper</span>
              <Pill tone="sage">Uploaded</Pill>
            </div>
            <div className="bj-card" style={{ padding: 18 }}>
              <div className="bj-row" style={{ gap: 14 }}>
                <div style={{ width: 56, height: 72, borderRadius: 4, background: "var(--surface-2)", border: "1px solid var(--hairline)", display: "grid", placeItems: "center", fontFamily: "var(--mono)", fontSize: 10, color: "var(--ink-3)" }}>PDF</div>
                <div className="bj-col" style={{ flex: 1, gap: 4 }}>
                  <span style={{ fontSize: 13, color: "var(--ink)", fontWeight: 500 }}>9702-mechanics-topical.pdf</span>
                  <span className="bj-mono" style={{ fontSize: 11, color: "var(--ink-3)" }}>2.1 MB · 14 pages</span>
                  <div className="bj-row" style={{ gap: 10, fontSize: 12, color: "var(--accent)", marginTop: 4 }}>
                    <span>Replace</span><span style={{ color: "var(--ink-4)" }}>·</span><span>Open</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* MS */}
          <div className="bj-col" style={{ gap: 14 }}>
            <div className="bj-row" style={{ justifyContent: "space-between" }}>
              <span style={{ fontSize: 13, fontWeight: 500 }}>Mark scheme</span>
              <Pill tone="straw">Drop here</Pill>
            </div>
            <div style={{
              padding: 22, borderRadius: 14,
              border: "1.5px dashed var(--hairline-strong)",
              background: "var(--bg-2)",
              minHeight: 120,
            }}>
              <div className="bj-col" style={{ alignItems: "center", gap: 8, justifyContent: "center", height: "100%" }}>
                <div style={{ width: 36, height: 36, borderRadius: 999, border: "1.5px solid var(--ink-3)", display: "grid", placeItems: "center", color: "var(--ink-3)", fontSize: 18 }}>↑</div>
                <span style={{ fontSize: 13, color: "var(--ink-2)" }}>Drop the matching mark scheme here</span>
                <span style={{ fontSize: 11, color: "var(--ink-3)" }}>PDF · up to 25MB · or <span style={{ color: "var(--accent)" }}>browse</span></span>
              </div>
            </div>
          </div>
        </div>

        {/* Metadata */}
        <div style={{ marginTop: 36 }}>
          <SectionHead kicker="Tag this assignment" title="A broad topic label helps Bujhchi track patterns" />
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 14 }}>
            <div className="bj-col" style={{ gap: 6 }}>
              <span style={{ fontSize: 11, color: "var(--ink-3)" }}>Title</span>
              <div className="bj-card" style={{ padding: "10px 14px" }}>Mechanics — Forces &amp; Motion</div>
            </div>
            <div className="bj-col" style={{ gap: 6 }}>
              <span style={{ fontSize: 11, color: "var(--ink-3)" }}>Subject</span>
              <div className="bj-card" style={{ padding: "10px 14px" }}>AS Physics · CIE 9702</div>
            </div>
            <div className="bj-col" style={{ gap: 6 }}>
              <span style={{ fontSize: 11, color: "var(--ink-3)" }}>Topic</span>
              <div className="bj-card" style={{ padding: "10px 14px", color: "var(--ink-2)" }}>Forces, moments &amp; momentum</div>
            </div>
          </div>
        </div>

        <div className="bj-row" style={{ justifyContent: "flex-end", marginTop: 36, gap: 10 }}>
          <Btn kind="ghost">Cancel</Btn>
          <Btn kind="primary">Continue · extract questions →</Btn>
        </div>
      </main>
    </div>
  );
}

// ─── Assignment creation · step 2 — Confirm extracted questions ───────
function WebAssignCreate2() {
  const qs = [
    { n: "Q1", t: "Kinematics — Distance vs displacement", marks: 6, sub: 3, picked: true,  topic: "Kinematics" },
    { n: "Q2", t: "Newton's third law · reaction pairs",   marks: 8, sub: 2, picked: true,  topic: "Newton's laws", needs: "Subpart split looks off" },
    { n: "Q3", t: "Moments about a pivot",                  marks: 9, sub: 3, picked: true,  topic: "Moments" },
    { n: "Q4", t: "Work, energy and power",                 marks: 9, sub: 4, picked: true,  topic: "Energy" },
    { n: "Q5", t: "Momentum in 1-D and 2-D collisions",     marks: 8, sub: 3, picked: true,  topic: "Momentum" },
    { n: "Q6", t: "Projectile motion (advanced)",           marks: 10, sub: 4, picked: false, topic: "Kinematics" },
    { n: "Q7", t: "Circular motion (out of topic)",         marks: 8, sub: 3, picked: false, topic: "Circular motion" },
  ];
  const pickedTotal = qs.filter(q => q.picked).reduce((s, q) => s + q.marks, 0);
  const pickedCount = qs.filter(q => q.picked).length;

  return (
    <div className="bj" style={{ width: 1320, height: 980, display: "flex", flexDirection: "column" }}>
      <WebTopBar />
      <main style={{ flex: 1, padding: "26px 56px 40px", overflow: "hidden" }}>
        <div className="bj-row" style={{ justifyContent: "space-between", marginBottom: 22 }}>
          <Crumbs items={["AS Physics", "Assignments", "New assignment", "Confirm questions"]} />
          <span className="bj-mono" style={{ fontSize: 12, color: "var(--ink-3)" }}>Step 2 of 4</span>
        </div>

        <div className="bj-row" style={{ justifyContent: "space-between", alignItems: "flex-end", marginBottom: 22 }}>
          <div className="bj-col" style={{ gap: 6 }}>
            <h1 className="bj-serif" style={{ fontSize: 28, fontWeight: 400 }}>Confirm what to assign</h1>
            <div className="bj-serif" style={{ fontSize: 14, color: "var(--ink-2)", maxWidth: 700, lineHeight: 1.45 }}>
              Bujhchi extracted <span style={{ color: "var(--ink)" }}>7 questions · 22 subparts</span> from your PDFs.
              Pick what to assign. You can correct any structure or marks before publishing.
            </div>
          </div>
          <Btn kind="ghost" size="sm">Select all</Btn>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 320px", gap: 32 }}>
          {/* Questions */}
          <section className="bj-col" style={{ gap: 10 }}>
            {qs.map((q, i) => (
              <div key={i} className="bj-row" style={{
                padding: "16px 18px", gap: 16,
                background: q.picked ? "var(--surface)" : "var(--bg-2)",
                border: q.picked ? "1px solid var(--hairline-strong)" : "1px solid var(--hairline)",
                borderRadius: 10, alignItems: "flex-start",
                opacity: q.picked ? 1 : 0.7,
              }}>
                <div style={{
                  width: 20, height: 20, borderRadius: 5, marginTop: 2,
                  background: q.picked ? "var(--ink)" : "transparent",
                  border: q.picked ? "1px solid var(--ink)" : "1.5px solid var(--hairline-strong)",
                  color: q.picked ? "var(--bg)" : "transparent",
                  display: "grid", placeItems: "center", fontSize: 11, fontWeight: 600,
                }}>✓</div>
                <div className="bj-col" style={{ flex: 1, gap: 4 }}>
                  <div className="bj-row" style={{ gap: 10, alignItems: "baseline" }}>
                    <span className="bj-mono" style={{ fontSize: 13, color: "var(--ink-2)" }}>{q.n}</span>
                    <span className="bj-serif" style={{ fontSize: 15, fontWeight: 500 }}>{q.t}</span>
                  </div>
                  <div className="bj-row" style={{ gap: 12, fontSize: 11, color: "var(--ink-3)" }}>
                    <span>{q.sub} subparts</span>
                    <span>·</span>
                    <span>{q.topic}</span>
                    {q.needs && (
                      <>
                        <span>·</span>
                        <span style={{ color: "var(--straw)" }}>{q.needs}</span>
                      </>
                    )}
                  </div>
                </div>
                <span className="bj-serif bj-num" style={{ fontSize: 18, color: q.picked ? "var(--ink)" : "var(--ink-3)", minWidth: 50, textAlign: "right" }}>
                  {q.marks}<span style={{ fontSize: 10, color: "var(--ink-4)" }}> marks</span>
                </span>
                <Btn kind="ghost" size="sm" style={{ fontSize: 11, padding: "4px 10px" }}>Edit</Btn>
              </div>
            ))}
          </section>

          {/* Summary */}
          <aside className="bj-col" style={{ gap: 22 }}>
            <div className="bj-card" style={{ padding: 22 }}>
              <SectionHead kicker="Assignment summary" title="So far" />
              <div className="bj-col" style={{ gap: 12 }}>
                <div className="bj-row" style={{ justifyContent: "space-between" }}>
                  <span style={{ fontSize: 12, color: "var(--ink-3)" }}>Questions selected</span>
                  <span className="bj-serif bj-num" style={{ fontSize: 16 }}>{pickedCount}</span>
                </div>
                <div className="bj-row" style={{ justifyContent: "space-between" }}>
                  <span style={{ fontSize: 12, color: "var(--ink-3)" }}>Total marks</span>
                  <span className="bj-serif bj-num" style={{ fontSize: 16 }}>{pickedTotal}</span>
                </div>
                <div className="bj-row" style={{ justifyContent: "space-between" }}>
                  <span style={{ fontSize: 12, color: "var(--ink-3)" }}>Subparts</span>
                  <span className="bj-serif bj-num" style={{ fontSize: 16 }}>15</span>
                </div>
              </div>
            </div>

            <div className="bj-card" style={{ padding: 22 }}>
              <SectionHead kicker="Heads up" title="One subpart split needs your eye" />
              <div className="bj-row" style={{ gap: 10, padding: 12, background: "var(--straw-soft)", borderRadius: 8 }}>
                <span style={{ fontSize: 18, color: "var(--straw)", marginTop: -2 }}>!</span>
                <div className="bj-col" style={{ gap: 4 }}>
                  <span style={{ fontSize: 12, color: "var(--ink)", fontWeight: 500 }}>Q2 was extracted as 2 subparts.</span>
                  <span style={{ fontSize: 11, color: "var(--ink-3)", lineHeight: 1.45 }}>The mark scheme suggests 3. Open to confirm.</span>
                </div>
              </div>
            </div>

            <div className="bj-card" style={{ padding: 22 }}>
              <SectionHead kicker="Mark scheme" title="9702-mechanics-ms.pdf" />
              <div style={{ fontSize: 12, color: "var(--ink-3)", lineHeight: 1.5 }}>
                Bujhchi will ground every grade in this mark scheme. Subpart
                marks come from M1/A1/B1 conventions in the document.
              </div>
            </div>
          </aside>
        </div>

        <div className="bj-row" style={{ justifyContent: "space-between", marginTop: 28 }}>
          <Btn kind="ghost">← Back</Btn>
          <Btn kind="primary">Continue · preview &amp; deadline →</Btn>
        </div>
      </main>
    </div>
  );
}

// ─── Assignment creation · step 3 — Preview & publish ─────────────────
function WebAssignCreate3() {
  return (
    <div className="bj" style={{ width: 1320, height: 900, display: "flex", flexDirection: "column" }}>
      <WebTopBar />
      <main style={{ flex: 1, padding: "26px 56px 40px", overflow: "hidden" }}>
        <div className="bj-row" style={{ justifyContent: "space-between", marginBottom: 22 }}>
          <Crumbs items={["AS Physics", "Assignments", "New assignment", "Preview & deadline"]} />
          <span className="bj-mono" style={{ fontSize: 12, color: "var(--ink-3)" }}>Step 3 of 4</span>
        </div>

        <h1 className="bj-serif" style={{ fontSize: 28, fontWeight: 400, marginBottom: 22 }}>Set deadline and review</h1>

        <div style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr", gap: 32 }}>
          {/* Preview PDF */}
          <section>
            <div className="bj-row" style={{ marginBottom: 12, justifyContent: "space-between" }}>
              <span style={{ fontSize: 13, fontWeight: 500 }}>Student-facing preview</span>
              <span style={{ fontSize: 12, color: "var(--accent)" }}>Open full PDF</span>
            </div>
            <div className="bj-card" style={{ padding: 28, background: "var(--surface)" }}>
              <div className="bj-col" style={{ gap: 14, color: "var(--ink)" }}>
                <div className="bj-row" style={{ justifyContent: "space-between", paddingBottom: 14, borderBottom: "1px solid var(--hairline)" }}>
                  <div className="bj-col" style={{ gap: 2 }}>
                    <span style={{ fontSize: 11, color: "var(--ink-3)", letterSpacing: 0.08, textTransform: "uppercase" }}>CIE 9702 · AS Physics</span>
                    <span className="bj-serif" style={{ fontSize: 18, fontWeight: 500 }}>Mechanics — Forces &amp; Motion</span>
                  </div>
                  <span className="bj-mono" style={{ fontSize: 11, color: "var(--ink-3)" }}>5 questions · 40 marks</span>
                </div>

                {[
                  { n: "Q1", t: "Define displacement and explain how it differs from distance travelled.", m: 6 },
                  { n: "Q2", t: "A book rests on a table. Identify the Newton's third law pair to the table's reaction force on the book.", m: 8 },
                  { n: "Q3", t: "A 6.0 m beam pivots at A. A 40 N force acts perpendicular to the beam at 0.6 m from A. Calculate the moment about A and state its direction.", m: 9 },
                ].map((q, i) => (
                  <div key={i} className="bj-row" style={{ gap: 16, padding: "10px 0", borderBottom: "1px dashed var(--hairline)" }}>
                    <span className="bj-mono" style={{ fontSize: 13, color: "var(--ink-2)", flexShrink: 0, paddingTop: 2 }}>{q.n}</span>
                    <span className="bj-serif" style={{ fontSize: 14, color: "var(--ink-2)", flex: 1, lineHeight: 1.5, textWrap: "pretty" }}>{q.t}</span>
                    <span className="bj-serif bj-num" style={{ fontSize: 13, color: "var(--ink-3)", flexShrink: 0 }}>[{q.m}]</span>
                  </div>
                ))}
                <div style={{ fontSize: 12, color: "var(--ink-3)", textAlign: "center", padding: "10px 0" }}>+ Q4 · Q5</div>
              </div>
            </div>
          </section>

          {/* Deadline + Batches + Cost preview */}
          <section className="bj-col" style={{ gap: 22 }}>
            <div>
              <span style={{ fontSize: 11, letterSpacing: 0.12, textTransform: "uppercase", color: "var(--ink-3)", fontWeight: 500 }}>Deliver to batches</span>
              <div className="bj-col" style={{ gap: 8, marginTop: 8 }}>
                {[
                  { n: "AS Physics · Sat 4 PM", s: "38 students", on: true },
                  { n: "Revision Group", s: "12 students", on: true },
                  { n: "A2 Physics · Sun 6 PM", s: "24 students · different topic", on: false },
                ].map((b, i) => (
                  <div key={i} className="bj-row" style={{
                    padding: "10px 14px",
                    border: b.on ? "1.5px solid var(--ink)" : "1px solid var(--hairline)",
                    background: b.on ? "var(--bg-2)" : "var(--surface)",
                    borderRadius: 8, gap: 12,
                  }}>
                    <div style={{
                      width: 18, height: 18, borderRadius: 5,
                      background: b.on ? "var(--ink)" : "transparent",
                      border: b.on ? "1px solid var(--ink)" : "1.5px solid var(--hairline-strong)",
                      color: b.on ? "var(--bg)" : "transparent",
                      display: "grid", placeItems: "center", fontSize: 10, fontWeight: 600,
                    }}>✓</div>
                    <div className="bj-col" style={{ flex: 1, gap: 2 }}>
                      <span style={{ fontSize: 13, fontWeight: b.on ? 500 : 400 }}>{b.n}</span>
                      <span style={{ fontSize: 11, color: "var(--ink-3)" }}>{b.s}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <span style={{ fontSize: 11, letterSpacing: 0.12, textTransform: "uppercase", color: "var(--ink-3)", fontWeight: 500 }}>Deadline</span>
              <div className="bj-card" style={{ padding: 16, marginTop: 8 }}>
                <div className="bj-row" style={{ justifyContent: "space-between" }}>
                  <span className="bj-serif" style={{ fontSize: 18, fontWeight: 500 }}>Sunday 25 May</span>
                  <span className="bj-mono" style={{ fontSize: 13, color: "var(--ink-2)" }}>11:59 PM</span>
                </div>
                <div style={{ fontSize: 11, color: "var(--ink-3)", marginTop: 6 }}>Students get 6 days. Auto-submit at deadline.</div>
              </div>
            </div>

            {/* Cost preview */}
            <div className="bj-card" style={{ padding: 18, background: "var(--bg-2)", border: "1px solid var(--hairline-strong)" }}>
              <SectionHead kicker="Estimated maximum cost" title="At publish time" />
              <div className="bj-col" style={{ gap: 10 }}>
                <div className="bj-row" style={{ justifyContent: "space-between", fontSize: 13 }}>
                  <span style={{ color: "var(--ink-2)" }}>Answer items × students (max)</span>
                  <span className="bj-num">5 × 50</span>
                </div>
                <div className="bj-row" style={{ justifyContent: "space-between", fontSize: 13 }}>
                  <span style={{ color: "var(--ink-2)" }}>Estimated checks</span>
                  <span className="bj-serif bj-num" style={{ fontSize: 18 }}>250</span>
                </div>
                <div className="bj-row" style={{ justifyContent: "space-between", fontSize: 13, paddingTop: 8, borderTop: "1px solid var(--hairline)" }}>
                  <span style={{ color: "var(--ink-2)" }}>Your balance</span>
                  <span className="bj-num">312 checks</span>
                </div>
              </div>
              <div style={{ marginTop: 12, padding: 10, background: "var(--sage-soft)", borderRadius: 6, fontSize: 11, color: "oklch(0.42 0.06 150)", lineHeight: 1.45 }}>
                You can publish — actual usage is calculated after the deadline, only for students who submit.
              </div>
            </div>
          </section>
        </div>

        <div className="bj-row" style={{ justifyContent: "space-between", marginTop: 32, paddingTop: 24, borderTop: "1px solid var(--hairline)" }}>
          <Btn kind="ghost">← Back</Btn>
          <div className="bj-row" style={{ gap: 10 }}>
            <Btn kind="ghost">Save draft</Btn>
            <Btn kind="primary">Publish to 2 batches</Btn>
          </div>
        </div>
      </main>
    </div>
  );
}

// ─── Assignment list ──────────────────────────────────────────────────
function WebAssignmentList() {
  const items = [
    { t: "Mechanics — Forces & Motion", batch: "AS Physics",   when: "Closed · 2h ago",     state: "ready",   sub: "31/38", avg: "65%",  due: "—",       n: 5 },
    { t: "Thermal Physics — Heat Transfer", batch: "O-Level Physics", when: "Closed · yesterday",  state: "ready",   sub: "39/41", avg: "60%",  due: "—",       n: 4 },
    { t: "Capacitance",                  batch: "A2 Physics",   when: "Closed · Mon",        state: "held",    sub: "21/24", avg: "—",    due: "—",       n: 6 },
    { t: "Past Paper 2023 Oct/Nov · P2", batch: "Revision Group", when: "Closed · 3d ago",   state: "ready",   sub: "11/12", avg: "70%",  due: "—",       n: 7 },
    { t: "Electric circuits — KVL practice", batch: "AS Physics", when: "Open",              state: "open",    sub: "18/38", avg: "—",    due: "Sun · 2d", n: 5 },
    { t: "Newton's laws",                batch: "AS Physics",   when: "Closed · May 12",     state: "ready",   sub: "33/38", avg: "58%",  due: "—",       n: 4 },
    { t: "Kinematics 2D",                batch: "AS Physics",   when: "Closed · May 3",      state: "ready",   sub: "34/38", avg: "62%",  due: "—",       n: 4 },
  ];
  const stateMap = {
    ready: { tone: "sage", label: "Diagnosis ready" },
    held:  { tone: "straw", label: "Held · needs credits" },
    open:  { tone: "ink", label: "Open" },
  };
  return (
    <div className="bj" style={{ width: 1320, height: 900, display: "flex", flexDirection: "column" }}>
      <WebTopBar />
      <main style={{ flex: 1, padding: "26px 56px 40px", overflow: "hidden" }}>
        <div className="bj-row" style={{ justifyContent: "space-between", marginBottom: 22 }}>
          <Crumbs items={["Assignments"]} />
          <div className="bj-row" style={{ gap: 8 }}>
            <Btn kind="ghost" size="sm">Filter</Btn>
            <Btn kind="primary" size="sm">+ New assignment</Btn>
          </div>
        </div>

        <div className="bj-row" style={{ justifyContent: "space-between", alignItems: "flex-end", marginBottom: 22 }}>
          <div className="bj-col" style={{ gap: 6 }}>
            <h1 className="bj-serif" style={{ fontSize: 28, fontWeight: 400 }}>Assignments</h1>
            <div style={{ fontSize: 13, color: "var(--ink-2)" }}>28 total · 3 with new results to read · 1 held</div>
          </div>
          <div className="bj-row" style={{ gap: 22, fontSize: 13 }}>
            <span style={{ color: "var(--ink)", borderBottom: "1.5px solid var(--ink)", paddingBottom: 6, fontWeight: 500 }}>All</span>
            <span style={{ color: "var(--ink-3)" }}>Open</span>
            <span style={{ color: "var(--ink-3)" }}>To read</span>
            <span style={{ color: "var(--ink-3)" }}>Drafts</span>
            <span style={{ color: "var(--ink-3)" }}>Library</span>
          </div>
        </div>

        <div className="bj-card" style={{ padding: 0, overflow: "hidden" }}>
          <div className="bj-row bj-hair-b" style={{ padding: "12px 18px", fontSize: 11, letterSpacing: 0.08, textTransform: "uppercase", color: "var(--ink-3)", fontWeight: 500, background: "var(--bg-2)" }}>
            <div style={{ flex: 2 }}>Assignment</div>
            <div style={{ flex: 1.2 }}>Batch</div>
            <div style={{ flex: 0.6 }}>Submitted</div>
            <div style={{ flex: 0.6 }}>Average</div>
            <div style={{ width: 160, textAlign: "right" }}>State</div>
            <div style={{ width: 90, textAlign: "right" }}>Action</div>
          </div>
          {items.map((a, i) => {
            const st = stateMap[a.state];
            return (
              <div key={i} className="bj-row" style={{
                padding: "14px 18px",
                borderBottom: i < items.length - 1 ? "1px solid var(--hairline)" : "none",
                background: a.state === "held" ? "oklch(0.985 0.022 75)" : "transparent",
              }}>
                <div className="bj-col" style={{ flex: 2, gap: 2 }}>
                  <span style={{ fontSize: 13, color: "var(--ink)", fontWeight: 500 }}>{a.t}</span>
                  <span style={{ fontSize: 11, color: "var(--ink-3)" }}>{a.n} questions · {a.when}</span>
                </div>
                <div style={{ flex: 1.2, fontSize: 13, color: "var(--ink-2)" }}>{a.batch}</div>
                <div style={{ flex: 0.6, fontFamily: "var(--serif)", fontVariantNumeric: "tabular-nums", fontSize: 13 }}>{a.sub}</div>
                <div style={{ flex: 0.6, fontFamily: "var(--serif)", fontVariantNumeric: "tabular-nums", fontSize: 13, color: a.avg === "—" ? "var(--ink-3)" : "var(--ink)" }}>{a.avg}</div>
                <div style={{ width: 160, textAlign: "right" }}>
                  <Pill tone={st.tone} style={{ marginLeft: "auto" }}>{st.label}</Pill>
                </div>
                <div style={{ width: 90, textAlign: "right" }}>
                  <span style={{ fontSize: 12, color: "var(--accent)" }}>
                    {a.state === "ready" ? "Read →"
                      : a.state === "held"  ? "Process →"
                      : "Manage →"}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </main>
    </div>
  );
}

// ─── Per-question view ────────────────────────────────────────────────
function WebPerQuestion() {
  const subparts = [
    { n: "(a)", desc: "Identifies pivot and perpendicular distance", marks: 1, full: 28, partial: 0, zero: 3,  blank: 0 },
    { n: "(b)", desc: "Calculates moment as F × d correctly",        marks: 1, full: 21, partial: 6, zero: 4,  blank: 0 },
    { n: "(c)", desc: "States final answer with unit (N m)",          marks: 1, full: 17, partial: 0, zero: 14, blank: 0 },
  ];
  const wrongAnswers = [
    { val: "24",         note: "Number correct, unit missing", count: 11, tone: "clay" },
    { val: "24 N",        note: "Wrong unit (force not moment)", count: 2, tone: "clay" },
    { val: "2.4 Nm",      note: "Decimal error",               count: 1, tone: "clay" },
  ];

  return (
    <div className="bj" style={{ width: 1320, height: 900, display: "flex", flexDirection: "column" }}>
      <WebTopBar />
      <main style={{ flex: 1, padding: "26px 56px 40px", overflow: "hidden" }}>
        <div className="bj-row" style={{ justifyContent: "space-between", marginBottom: 22 }}>
          <Crumbs items={["AS Physics", "Mechanics — Forces & Motion", "Per question"]} />
          <div className="bj-row" style={{ gap: 22, fontSize: 13 }}>
            <span style={{ color: "var(--ink-3)" }}>Class Diagnosis</span>
            <span style={{ color: "var(--ink-3)" }}>Full Results</span>
            <span style={{ color: "var(--ink)", borderBottom: "1.5px solid var(--ink)", paddingBottom: 6, fontWeight: 500 }}>Per question</span>
          </div>
        </div>

        {/* Question selector */}
        <div className="bj-row" style={{ gap: 8, marginBottom: 24 }}>
          {["Q1", "Q2", "Q3", "Q4", "Q5"].map((q, i) => (
            <button key={i} style={{
              padding: "10px 18px", borderRadius: 8, fontSize: 13,
              border: q === "Q3" ? "1.5px solid var(--ink)" : "1px solid var(--hairline)",
              background: q === "Q3" ? "var(--bg-2)" : "var(--surface)",
              fontFamily: "var(--mono)",
              fontWeight: q === "Q3" ? 500 : 400,
              color: q === "Q3" ? "var(--ink)" : "var(--ink-2)",
              cursor: "pointer",
            }}>{q}</button>
          ))}
        </div>

        <div className="bj-row" style={{ gap: 22, marginBottom: 30, alignItems: "flex-end" }}>
          <div className="bj-col" style={{ gap: 6, flex: 1 }}>
            <div className="bj-row" style={{ gap: 8 }}>
              <Pill tone="ink">Q3 · Moments</Pill>
              <Pill tone="ghost">3 subparts · 9 marks</Pill>
              <Pill tone="clay">Weakest question</Pill>
            </div>
            <h1 className="bj-serif" style={{ fontSize: 24, fontWeight: 400, lineHeight: 1.3, maxWidth: 720 }}>
              A 6.0 m beam pivots at A. A 40 N force acts perpendicular to the beam at 0.6 m from A. Calculate the moment about A.
            </h1>
          </div>
          <div className="bj-col" style={{ alignItems: "flex-end", gap: 4 }}>
            <span className="bj-serif bj-num" style={{ fontSize: 28 }}>5.2<span style={{ fontSize: 14, color: "var(--ink-3)" }}>/9</span></span>
            <span style={{ fontSize: 11, color: "var(--ink-3)" }}>Class average</span>
          </div>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr", gap: 36 }}>
          {/* Subpart breakdown */}
          <section>
            <SectionHead kicker="Subpart breakdown" title="How marks were distributed" hint="Out of 31 submitted" />
            <div className="bj-col" style={{ gap: 14 }}>
              {subparts.map((sp, i) => (
                <div key={i} className="bj-card" style={{ padding: 18 }}>
                  <div className="bj-row" style={{ justifyContent: "space-between", marginBottom: 12 }}>
                    <div className="bj-row" style={{ gap: 10, alignItems: "baseline" }}>
                      <span className="bj-mono" style={{ fontSize: 13, color: "var(--ink-2)" }}>{sp.n}</span>
                      <span className="bj-serif" style={{ fontSize: 14 }}>{sp.desc}</span>
                    </div>
                    <span className="bj-mono" style={{ fontSize: 11, color: "var(--ink-3)" }}>{sp.marks} mark</span>
                  </div>
                  {/* Stacked bar */}
                  <div className="bj-row" style={{ height: 10, borderRadius: 3, overflow: "hidden", background: "var(--hairline)" }}>
                    {sp.full    > 0 && <div style={{ flex: sp.full,    background: "var(--sage)" }} />}
                    {sp.partial > 0 && <div style={{ flex: sp.partial, background: "var(--straw)" }} />}
                    {sp.zero    > 0 && <div style={{ flex: sp.zero,    background: "var(--clay)" }} />}
                    {sp.blank   > 0 && <div style={{ flex: sp.blank,   background: "var(--hairline-strong)" }} />}
                  </div>
                  <div className="bj-row" style={{ gap: 16, marginTop: 8, fontSize: 11, color: "var(--ink-3)" }}>
                    <span className="bj-row" style={{ gap: 6 }}>
                      <span className="bj-dot sage" /><span className="bj-num">{sp.full}</span> full
                    </span>
                    {sp.partial > 0 && (
                      <span className="bj-row" style={{ gap: 6 }}>
                        <span className="bj-dot straw" /><span className="bj-num">{sp.partial}</span> partial
                      </span>
                    )}
                    <span className="bj-row" style={{ gap: 6 }}>
                      <span className="bj-dot clay" /><span className="bj-num">{sp.zero}</span> no marks
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Common wrong answers + mark scheme */}
          <section className="bj-col" style={{ gap: 22 }}>
            <div>
              <SectionHead kicker="Common wrong answers" title="What students actually wrote" hint="Q3(c) · final answer slot" />
              <div className="bj-col" style={{ gap: 10 }}>
                {wrongAnswers.map((w, i) => (
                  <div key={i} className="bj-row" style={{ padding: "12px 14px", border: "1px solid var(--hairline)", borderRadius: 8, gap: 12, background: "var(--surface)" }}>
                    <div className="bj-serif bj-num" style={{ fontSize: 22, color: "var(--ink)", minWidth: 60 }}>{w.val}</div>
                    <div className="bj-col" style={{ flex: 1, gap: 2 }}>
                      <span style={{ fontSize: 12, color: "var(--ink-3)" }}>{w.note}</span>
                    </div>
                    <span className="bj-serif bj-num" style={{ fontSize: 14, color: "var(--clay)" }}>{w.count}×</span>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <SectionHead kicker="Mark scheme" title="What the answer should contain" />
              <div className="bj-card" style={{ padding: 18 }}>
                <div className="bj-col" style={{ gap: 12 }}>
                  {[
                    { code: "M1", t: "Recognises moment = F × d about pivot A." },
                    { code: "A1", t: "Calculates moment = 40 × 0.6 = 24." },
                    { code: "B1", t: "States unit as N m (or equivalent)." },
                  ].map((r, i) => (
                    <div key={i} className="bj-row" style={{ gap: 12, alignItems: "flex-start" }}>
                      <span className="bj-mono" style={{ fontSize: 11, color: "var(--accent)", padding: "2px 8px", background: "var(--accent-soft)", borderRadius: 999, fontWeight: 500 }}>{r.code}</span>
                      <span className="bj-serif" style={{ flex: 1, fontSize: 13, color: "var(--ink)", lineHeight: 1.5 }}>{r.t}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}

// ─── Recommend practice (August) ──────────────────────────────────────
function WebRecommendPractice() {
  return (
    <div className="bj" style={{ width: 1320, height: 820, position: "relative", overflow: "hidden" }}>
      <div style={{ position: "absolute", inset: 0, filter: "blur(2px)", opacity: 0.4, pointerEvents: "none" }}>
        <WebTopBar />
      </div>
      <div style={{ position: "absolute", inset: 0, background: "oklch(0.22 0.008 80 / 0.32)" }} />

      <div style={{
        position: "absolute", top: "50%", left: "50%", transform: "translate(-50%, -50%)",
        width: 680, background: "var(--surface)", borderRadius: 16,
        border: "1px solid var(--hairline-strong)",
        boxShadow: "0 24px 60px oklch(0.22 0.008 80 / 0.15)",
        overflow: "hidden",
      }}>
        <div className="bj-row bj-hair-b" style={{ padding: "20px 28px", justifyContent: "space-between" }}>
          <div className="bj-col" style={{ gap: 4 }}>
            <div style={{ fontSize: 11, letterSpacing: 0.14, textTransform: "uppercase", color: "var(--ink-3)", fontWeight: 500 }}>Recommend practice</div>
            <h2 className="bj-serif" style={{ fontSize: 22, fontWeight: 400 }}>Suggest a full paper</h2>
          </div>
          <span style={{ fontSize: 18, color: "var(--ink-3)" }}>×</span>
        </div>

        <div style={{ padding: 28 }}>
          <div className="bj-serif" style={{ fontSize: 14, color: "var(--ink-2)", lineHeight: 1.5, marginBottom: 22 }}>
            Students decide whether to take it. They pay with their own paper pack.
            You'll see <span style={{ color: "var(--ink)" }}>completion only</span> unless they explicitly share the result.
          </div>

          {/* Target */}
          <div style={{ marginBottom: 22 }}>
            <span style={{ fontSize: 11, letterSpacing: 0.12, textTransform: "uppercase", color: "var(--ink-3)", fontWeight: 500 }}>Send to</span>
            <div className="bj-row" style={{ gap: 8, marginTop: 8 }}>
              <div style={{ flex: 1, padding: "10px 14px", borderRadius: 8, border: "1.5px solid var(--ink)", background: "var(--bg-2)", fontSize: 13 }}>
                Whole batch · AS Physics (38)
              </div>
              <div style={{ flex: 1, padding: "10px 14px", borderRadius: 8, border: "1px solid var(--hairline)", fontSize: 13, color: "var(--ink-3)" }}>
                Specific students
              </div>
            </div>
          </div>

          {/* Paper details */}
          <div>
            <span style={{ fontSize: 11, letterSpacing: 0.12, textTransform: "uppercase", color: "var(--ink-3)", fontWeight: 500 }}>Paper to recommend</span>
            <div className="bj-card" style={{ padding: 18, marginTop: 8 }}>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
                <div className="bj-col" style={{ gap: 4 }}>
                  <span style={{ fontSize: 11, color: "var(--ink-3)" }}>Board</span>
                  <span style={{ fontSize: 14 }}>Cambridge · CIE</span>
                </div>
                <div className="bj-col" style={{ gap: 4 }}>
                  <span style={{ fontSize: 11, color: "var(--ink-3)" }}>Subject &amp; paper</span>
                  <span style={{ fontSize: 14 }}>9702/22</span>
                </div>
                <div className="bj-col" style={{ gap: 4 }}>
                  <span style={{ fontSize: 11, color: "var(--ink-3)" }}>Session / year</span>
                  <span style={{ fontSize: 14 }}>October / November 2023</span>
                </div>
                <div className="bj-col" style={{ gap: 4 }}>
                  <span style={{ fontSize: 11, color: "var(--ink-3)" }}>Focus area</span>
                  <span style={{ fontSize: 14 }}>Mechanics · Q2–Q5</span>
                </div>
              </div>
            </div>
          </div>

          {/* Note */}
          <div style={{ marginTop: 22 }}>
            <span style={{ fontSize: 11, letterSpacing: 0.12, textTransform: "uppercase", color: "var(--ink-3)", fontWeight: 500 }}>Note to students (optional)</span>
            <div className="bj-card" style={{ padding: 14, marginTop: 8, fontSize: 13, color: "var(--ink-2)", lineHeight: 1.5 }}>
              Try the mechanics section first. Pay attention to units in your
              final answer — that's where most of you lost marks last week.
            </div>
          </div>

          <div className="bj-row" style={{ gap: 12, marginTop: 24, padding: "14px 16px", background: "var(--bg-2)", borderRadius: 8 }}>
            <span style={{ fontSize: 12, color: "var(--ink-3)" }}>Cost to you</span>
            <span style={{ fontSize: 12, color: "var(--ink)", fontWeight: 500 }}>None · students pay from their own paper pack</span>
          </div>

          <div className="bj-row" style={{ gap: 12, marginTop: 24 }}>
            <Btn kind="ghost" size="md" style={{ flex: 1, justifyContent: "center" }}>Cancel</Btn>
            <Btn kind="primary" size="md" style={{ flex: 2, justifyContent: "center" }}>Send recommendation to 38 students</Btn>
          </div>
        </div>
      </div>
    </div>
  );
}

Object.assign(window, { WebAssignCreate1, WebAssignCreate2, WebAssignCreate3, WebAssignmentList, WebPerQuestion, WebRecommendPractice });
