// Bujhchi — Web screens, part 1: Teacher Home + Class Diagnosis (hero)
// Single, focused direction. Calm. Marks first. Diagnosis-first.

// ─── Mocked Physics A-Level data ─────────────────────────────────────
const BATCH = "AS Physics · Sat 4 PM";
const BATCH_SIZE = 38;
const ASSIGNMENT_TITLE = "Mechanics — Forces & Motion";
const ASSIGNMENT_REF = "CIE 9702 · Topic-wise · May 2026";
const SUBMITTED = 31, MISSING = 6, UNREADABLE = 2;
const AVG_MARKS = 26, AVG_MAX = 40;

const WEAK_POINTS = [
  {
    topic: "Moments & equilibrium",
    subtopic: "Missing units in final answer",
    count: 14, qs: ["Q3", "Q5"], tone: "clay",
    pattern: "Most had the correct calculation but dropped the final unit on torque values.",
  },
  {
    topic: "Newton's laws",
    subtopic: "Reaction pairs omitted in free-body diagrams",
    count: 9, qs: ["Q2"], tone: "clay",
    pattern: "Students drew the applied force but missed the equal-opposite reaction.",
  },
  {
    topic: "Momentum",
    subtopic: "Vector direction not preserved",
    count: 7, qs: ["Q5(b)", "Q5(c)"], tone: "clay",
    pattern: "Magnitudes correct, but sign convention dropped in 2-D collision parts.",
  },
  {
    topic: "Kinematics",
    subtopic: "Significant figures inconsistent",
    count: 5, qs: ["Q1", "Q4"], tone: "straw",
    pattern: "Final answers given to 4 s.f. when working uses 3 s.f.",
  },
];

const STUDENTS_TO_CHECK = [
  { name: "Zayd Chowdhury",  reason: "Scored 11/40 · weakest on Newton's laws this batch.", marks: "11/40", tone: "clay"  },
  { name: "Imran Khan",      reason: "Did not submit. Missed previous assignment too.",     marks: "—",     tone: "clay"  },
  { name: "Faiza Akter",     reason: "5/40 — three questions left blank after Q2.",         marks: "5/40",  tone: "clay"  },
  { name: "Sara Iqbal",      reason: "Two answer photos unreadable. Needs clearer scan.",   marks: "—",     tone: "straw" },
];

const NOTABLE = [
  { name: "Ayesha Rahman", note: "37/40. Only student to fully resolve the 2-D momentum question.", tone: "sage" },
  { name: "Nadia Hossain", note: "Up from 18/40 → 31/40 across the last two assignments.",          tone: "sage" },
  { name: "Tahsin Karim",  note: "Strong on Q2 reaction pairs where most of the batch slipped.",     tone: "sage" },
];

// ─── Web — Teacher Home ──────────────────────────────────────────────
function WebHome() {
  return (
    <div className="bj" style={{ width: 1320, height: 820, display: "flex", flexDirection: "column" }}>
      <WebTopBar />
      <div style={{ flex: 1, display: "grid", gridTemplateColumns: "228px 1fr", minHeight: 0 }}>
        {/* Side rail */}
        <aside className="bj-hair-r" style={{ padding: "22px 18px", background: "var(--bg-2)" }}>
          <div style={{ fontSize: 11, letterSpacing: 0.14, textTransform: "uppercase", color: "var(--ink-3)", marginBottom: 10, fontWeight: 500 }}>Your batches</div>
          {[
            { name: "AS Physics", sub: "Sat 4 PM · 38 students", active: true,  dot: "clay"  },
            { name: "A2 Physics", sub: "Sun 6 PM · 24 students", active: false, dot: "straw" },
            { name: "O-Level Physics", sub: "Fri 3 PM · 41 students", active: false, dot: null },
            { name: "Revision Group", sub: "12 students", active: false, dot: null },
          ].map((b, i) => (
            <div key={i} className="bj-row" style={{
              padding: "10px 10px", borderRadius: 8, gap: 10,
              background: b.active ? "var(--surface)" : "transparent",
              border: b.active ? "1px solid var(--hairline)" : "1px solid transparent",
              marginBottom: 4,
            }}>
              <div className="bj-col" style={{ gap: 2, flex: 1 }}>
                <div className="bj-row" style={{ gap: 8 }}>
                  <span style={{ fontSize: 13, color: "var(--ink)", fontWeight: b.active ? 500 : 400 }}>{b.name}</span>
                  {b.dot && <span className={`bj-dot ${b.dot}`} title="Needs attention" />}
                </div>
                <span style={{ fontSize: 11, color: "var(--ink-3)" }}>{b.sub}</span>
              </div>
            </div>
          ))}
          <div style={{ marginTop: 14, paddingTop: 14, borderTop: "1px solid var(--hairline)" }}>
            <Btn kind="ghost" size="sm" style={{ width: "100%", justifyContent: "center" }}>+ New batch</Btn>
          </div>

          <div style={{ marginTop: 32, fontSize: 11, letterSpacing: 0.14, textTransform: "uppercase", color: "var(--ink-3)", marginBottom: 10, fontWeight: 500 }}>Plan</div>
          <div className="bj-card" style={{ padding: 14 }}>
            <div className="bj-row" style={{ justifyContent: "space-between", marginBottom: 8 }}>
              <span style={{ fontSize: 12, color: "var(--ink-3)" }}>Checks remaining</span>
              <span className="bj-serif bj-num" style={{ fontSize: 18 }}>312</span>
            </div>
            <ScoreBar value={312} max={500} tone="accent" />
            <div className="bj-row" style={{ justifyContent: "space-between", marginTop: 10, fontSize: 11, color: "var(--ink-3)" }}>
              <span>500 monthly · 188 used</span>
              <span>19 days left</span>
            </div>
          </div>
        </aside>

        {/* Main */}
        <main style={{ overflow: "hidden", padding: "28px 36px" }}>
          {/* Held-batch banner — important per spec */}
          <div className="bj-row" style={{
            padding: "14px 18px", borderRadius: 10,
            background: "oklch(0.97 0.025 75)",
            border: "1px solid oklch(0.86 0.06 75)",
            gap: 14, marginBottom: 24,
          }}>
            <div style={{ width: 8, height: 8, borderRadius: 999, background: "var(--straw)" }} />
            <div className="bj-col" style={{ flex: 1, gap: 2 }}>
              <div style={{ fontSize: 13, color: "var(--ink)", fontWeight: 500 }}>
                A2 Physics — “Capacitance” is held. Needs 42 more checks to process.
              </div>
              <div style={{ fontSize: 12, color: "var(--ink-3)" }}>
                Students see <span className="bj-mono">Awaiting teacher processing</span>. Resolve to release results.
              </div>
            </div>
            <Btn kind="ghost" size="sm">Top up</Btn>
            <Btn kind="primary" size="sm">Process now</Btn>
          </div>

          {/* Greeting + primary action */}
          <div className="bj-row" style={{ justifyContent: "space-between", alignItems: "flex-end", marginBottom: 22 }}>
            <div className="bj-col" style={{ gap: 6 }}>
              <div style={{ fontSize: 12, color: "var(--ink-3)" }}>Tuesday, 19 May</div>
              <h1 className="bj-serif" style={{ fontSize: 28, fontWeight: 400, letterSpacing: -0.01 }}>
                Good morning, Tahmid.
              </h1>
              <div style={{ fontSize: 14, color: "var(--ink-2)", maxWidth: 540 }}>
                Three batches have new results to read. <span style={{ color: "var(--ink)" }}>AS Physics Mechanics</span> is ready first.
              </div>
            </div>
            <div className="bj-row" style={{ gap: 8 }}>
              <Btn kind="ghost">Library</Btn>
              <Btn kind="primary">+ New assignment</Btn>
            </div>
          </div>

          {/* Two-col body */}
          <div style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr", gap: 24 }}>
            {/* Recent diagnoses */}
            <div className="bj-card" style={{ padding: 22 }}>
              <SectionHead
                kicker="Class Diagnosis"
                title="Latest from your batches"
                hint="Three reports ready to read"
                action={<Btn kind="plain" size="sm" style={{ color: "var(--accent)" }}>View all →</Btn>}
              />
              {[
                {
                  batch: "AS Physics · Sat 4 PM", title: "Mechanics — Forces & Motion",
                  when: "Processed 2 hrs ago", avg: "26/40", pct: 65, submitted: "31/38", ready: true,
                  insight: "Many lost marks on units and reaction pairs, even where the method was right.",
                  tone: "clay",
                },
                {
                  batch: "O-Level Physics · Fri 3 PM", title: "Thermal Physics — Heat Transfer",
                  when: "Processed yesterday", avg: "18/30", pct: 60, submitted: "39/41", ready: true,
                  insight: "Conduction explanations strong; convection often missing the density argument.",
                  tone: "straw",
                },
                {
                  batch: "Revision Group", title: "Past Paper 2023 Oct/Nov · P2",
                  when: "Processed 3 days ago", avg: "42/60", pct: 70, submitted: "11/12", ready: true,
                  insight: "Solid across mechanics; quantum questions left blank by half the group.",
                  tone: "sage",
                },
              ].map((r, i) => (
                <div key={i} className="bj-row bj-hair-b" style={{ padding: "16px 0", gap: 18, alignItems: "flex-start" }}>
                  <MarkBadge value={r.avg.split("/")[0]} max={r.avg.split("/")[1]} tone={r.tone} size={56} />
                  <div className="bj-col" style={{ flex: 1, gap: 6 }}>
                    <div className="bj-row" style={{ gap: 10, alignItems: "baseline" }}>
                      <span style={{ fontSize: 14, color: "var(--ink)", fontWeight: 500 }}>{r.title}</span>
                      <span style={{ fontSize: 11, color: "var(--ink-3)" }}>{r.batch}</span>
                    </div>
                    <div className="bj-serif" style={{ fontSize: 14, color: "var(--ink-2)", textWrap: "pretty", maxWidth: 460, lineHeight: 1.4 }}>
                      {r.insight}
                    </div>
                    <div className="bj-row" style={{ gap: 14, fontSize: 11, color: "var(--ink-3)", marginTop: 2 }}>
                      <span>{r.when}</span>
                      <span>·</span>
                      <span>{r.submitted} submitted</span>
                      <span>·</span>
                      <span className="bj-num">{r.pct}%</span>
                    </div>
                  </div>
                  <Btn kind="ghost" size="sm">Read →</Btn>
                </div>
              ))}
              <div style={{ height: 0 }} />
            </div>

            {/* Right column: held batch + students needing attention rollup */}
            <div className="bj-col" style={{ gap: 24 }}>
              <div className="bj-card" style={{ padding: 22 }}>
                <SectionHead kicker="Across your batches" title="Repeated weak areas" hint="From the last 4 weeks" />
                {[
                  { topic: "Moments & equilibrium", cnt: 23 },
                  { topic: "Free-body diagrams",     cnt: 17 },
                  { topic: "Sig figs in final answer", cnt: 12 },
                  { topic: "Vector direction",       cnt: 9  },
                ].map((w, i) => (
                  <div key={i} className="bj-row" style={{ padding: "10px 0", gap: 12, borderBottom: i < 3 ? "1px solid var(--hairline)" : "none" }}>
                    <div style={{ flex: 1, fontSize: 13, color: "var(--ink-2)" }}>{w.topic}</div>
                    <FrequencyBar count={w.cnt} total={30} tone="clay" width={86} />
                    <span className="bj-serif bj-num" style={{ fontSize: 14, color: "var(--ink)", minWidth: 22, textAlign: "right" }}>{w.cnt}</span>
                  </div>
                ))}
              </div>

              <div className="bj-card" style={{ padding: 22 }}>
                <SectionHead kicker="Coming up" title="Open assignments" />
                {[
                  { t: "Electric circuits — KVL practice", b: "AS Physics", due: "Sun · 2 days", n: "—" },
                  { t: "Capacitance — held",               b: "A2 Physics", due: "Closed Mon", n: "Process" },
                ].map((a, i) => (
                  <div key={i} className="bj-row" style={{ padding: "10px 0", gap: 12, borderBottom: i < 1 ? "1px solid var(--hairline)" : "none" }}>
                    <div className="bj-col" style={{ flex: 1, gap: 2 }}>
                      <span style={{ fontSize: 13, color: "var(--ink)" }}>{a.t}</span>
                      <span style={{ fontSize: 11, color: "var(--ink-3)" }}>{a.b} · {a.due}</span>
                    </div>
                    <Btn kind="plain" size="sm" style={{ color: "var(--accent)" }}>{a.n} →</Btn>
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

// ─── Web — Class Diagnosis (the hero screen) ─────────────────────────
function WebDiagnosis() {
  return (
    <div className="bj" style={{ width: 1320, height: 1180, display: "flex", flexDirection: "column" }}>
      <WebTopBar />
      <main style={{ flex: 1, padding: "26px 56px 56px", overflow: "hidden" }}>
        {/* Crumb + tabs */}
        <div className="bj-row" style={{ justifyContent: "space-between", marginBottom: 22 }}>
          <Crumbs items={["AS Physics", "Assignments", "Mechanics — Forces & Motion"]} />
          <div className="bj-row" style={{ gap: 22, fontSize: 13 }}>
            <span style={{ color: "var(--ink)", borderBottom: "1.5px solid var(--ink)", paddingBottom: 6, fontWeight: 500 }}>Class Diagnosis</span>
            <span style={{ color: "var(--ink-3)", paddingBottom: 6 }}>Full Results</span>
            <span style={{ color: "var(--ink-3)", paddingBottom: 6 }}>Per question</span>
          </div>
        </div>

        {/* Assignment header */}
        <div className="bj-row" style={{ justifyContent: "space-between", alignItems: "flex-end", marginBottom: 28 }}>
          <div className="bj-col" style={{ gap: 8 }}>
            <div className="bj-row" style={{ gap: 10 }}>
              <Pill tone="ghost">{ASSIGNMENT_REF}</Pill>
              <Pill tone="ink">{BATCH}</Pill>
              <Pill tone="sage">Processed · 11:42 AM</Pill>
            </div>
            <h1 className="bj-serif" style={{ fontSize: 30, fontWeight: 400 }}>{ASSIGNMENT_TITLE}</h1>
          </div>
          <div className="bj-row" style={{ gap: 8 }}>
            <Btn kind="ghost" size="sm">Open in print view</Btn>
            <Btn kind="ghost" size="sm">Reuse in another batch</Btn>
          </div>
        </div>

        {/* DIAGNOSIS HERO — the moment */}
        <section style={{ marginBottom: 32, paddingBottom: 32, borderBottom: "1px solid var(--hairline)" }}>
          <div style={{ fontSize: 11, letterSpacing: 0.14, textTransform: "uppercase", color: "var(--ink-3)", marginBottom: 14, fontWeight: 500 }}>
            What Bujhchi noticed
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1.55fr 1fr", gap: 56, alignItems: "start" }}>
            <Diagnosis style={{ fontSize: 34, maxWidth: 620, lineHeight: 1.22 }}>
              Most of the batch handled the calculation method, but <span style={{ background: "linear-gradient(transparent 60%, var(--clay-soft) 60%)" }}>14 students lost marks on final-answer details</span> — especially missing units in torque and momentum questions.
            </Diagnosis>

            {/* Context row */}
            <div className="bj-row" style={{ gap: 28, alignItems: "center", paddingLeft: 24, borderLeft: "1px solid var(--hairline)" }}>
              <Ring value={AVG_MARKS} max={AVG_MAX} size={88} thickness={5}
                label={<><span>{AVG_MARKS}</span><span style={{ fontSize: 11, color: "var(--ink-3)", fontFamily: "var(--mono)", marginLeft: 2 }}>/40</span></>}
                sub="Class average"/>
              <div className="bj-col" style={{ gap: 10, fontSize: 13, color: "var(--ink-2)" }}>
                <div className="bj-row" style={{ gap: 8 }}>
                  <span className="bj-serif bj-num" style={{ fontSize: 16, color: "var(--ink)" }}>65%</span>
                  <span style={{ color: "var(--ink-3)" }}>average</span>
                </div>
                <div className="bj-row" style={{ gap: 18, fontSize: 12 }}>
                  <span><span className="bj-num" style={{ color: "var(--ink)" }}>{SUBMITTED}</span> submitted</span>
                  <span><span className="bj-num" style={{ color: "var(--clay)" }}>{MISSING}</span> missing</span>
                  <span><span className="bj-num" style={{ color: "var(--straw)" }}>{UNREADABLE}</span> unreadable</span>
                </div>
                <div className="bj-col" style={{ gap: 6, marginTop: 4 }}>
                  <div style={{ fontSize: 11, color: "var(--ink-3)" }}>Score distribution</div>
                  <Distribution buckets={[1,2,4,5,7,6,4,2]} total={31} width={210} height={32} />
                  <div className="bj-row" style={{ justifyContent: "space-between", width: 210, fontFamily: "var(--mono)", fontSize: 10, color: "var(--ink-4)" }}>
                    <span>0</span><span>10</span><span>20</span><span>30</span><span>40</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Body: weak points (left) + students/notable/issues (right) */}
        <div style={{ display: "grid", gridTemplateColumns: "1.55fr 1fr", gap: 56 }}>
          {/* LEFT — Top weak points */}
          <section>
            <SectionHead
              kicker="Top weak points"
              title="Where marks were lost most often"
              hint="From the 31 submitted students"
            />
            <div className="bj-col" style={{ gap: 0 }}>
              {WEAK_POINTS.map((w, i) => (
                <div key={i} className="bj-col" style={{ padding: "20px 0", borderBottom: i < WEAK_POINTS.length - 1 ? "1px solid var(--hairline)" : "none", gap: 10 }}>
                  <div className="bj-row" style={{ gap: 16, alignItems: "baseline" }}>
                    <div className="bj-col" style={{ flex: 1, gap: 4 }}>
                      <div className="bj-row" style={{ gap: 10, alignItems: "baseline" }}>
                        <span className="bj-serif" style={{ fontSize: 17, fontWeight: 500 }}>{w.topic}</span>
                        <span style={{ fontSize: 13, color: "var(--ink-3)" }}>— {w.subtopic}</span>
                      </div>
                      <div className="bj-serif" style={{ fontSize: 14, color: "var(--ink-2)", maxWidth: 460, lineHeight: 1.45 }}>
                        {w.pattern}
                      </div>
                    </div>
                    <div className="bj-col" style={{ alignItems: "flex-end", gap: 6, minWidth: 180 }}>
                      <div className="bj-row" style={{ gap: 10, alignItems: "center" }}>
                        <FrequencyBar count={w.count} total={SUBMITTED} tone={w.tone} width={110} />
                        <span className="bj-serif bj-num" style={{ fontSize: 22, color: "var(--ink)" }}>{w.count}</span>
                      </div>
                      <div className="bj-row" style={{ gap: 6, fontSize: 11, color: "var(--ink-3)" }}>
                        <span>students ·</span>
                        {w.qs.map((q, j) => (
                          <span key={j} className="bj-mono" style={{ color: "var(--ink-2)" }}>{q}{j < w.qs.length - 1 ? "," : ""}</span>
                        ))}
                      </div>
                    </div>
                  </div>
                  <div className="bj-row" style={{ gap: 10, marginTop: 4 }}>
                    <Btn kind="ghost" size="sm">See affected students</Btn>
                    <Btn kind="plain" size="sm" style={{ color: "var(--accent)" }}>Read example answer →</Btn>
                  </div>
                </div>
              ))}
            </div>

            {/* Recommended next focus */}
            <div style={{ marginTop: 28, padding: 22, borderRadius: 14, border: "1px solid var(--hairline)", background: "var(--surface-2)" }}>
              <div style={{ fontSize: 11, letterSpacing: 0.14, textTransform: "uppercase", color: "var(--ink-3)", marginBottom: 8, fontWeight: 500 }}>
                Recommended next focus
              </div>
              <div className="bj-serif" style={{ fontSize: 18, color: "var(--ink)", lineHeight: 1.35, maxWidth: 540, marginBottom: 8 }}>
                Final-answer units in moment and momentum problems.
              </div>
              <div style={{ fontSize: 12, color: "var(--ink-3)", maxWidth: 540 }}>
                Based on 14 students losing marks across Q3 and Q5. Bujhchi recommends; you decide.
              </div>
            </div>
          </section>

          {/* RIGHT */}
          <section className="bj-col" style={{ gap: 28 }}>
            {/* Students to check in with */}
            <div>
              <SectionHead
                kicker="Attention"
                title="Students to check in with"
                hint="Not a ranking. Curated from this assignment."
              />
              <div className="bj-col" style={{ gap: 12 }}>
                {STUDENTS_TO_CHECK.map((s, i) => (
                  <div key={i} className="bj-row" style={{ gap: 12, padding: "12px 14px", border: "1px solid var(--hairline)", borderRadius: 10, background: "var(--surface)" }}>
                    <Initials name={s.name} size={32} tone={s.tone} />
                    <div className="bj-col" style={{ flex: 1, gap: 2 }}>
                      <div className="bj-row" style={{ justifyContent: "space-between", gap: 8 }}>
                        <span style={{ fontSize: 13, color: "var(--ink)", fontWeight: 500 }}>{s.name}</span>
                        <span className="bj-serif bj-num" style={{ fontSize: 13, color: s.tone === "straw" ? "var(--ink-3)" : "var(--ink)" }}>{s.marks}</span>
                      </div>
                      <span style={{ fontSize: 12, color: "var(--ink-2)", lineHeight: 1.4 }}>{s.reason}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Notable performance */}
            <div>
              <SectionHead kicker="Notable performance" title="Worth a mention" />
              <div className="bj-col" style={{ gap: 12 }}>
                {NOTABLE.map((s, i) => (
                  <div key={i} className="bj-row" style={{ gap: 12, padding: "12px 14px", border: "1px solid var(--hairline)", borderRadius: 10, background: "var(--surface)" }}>
                    <Initials name={s.name} size={32} tone="sage" />
                    <div className="bj-col" style={{ flex: 1, gap: 2 }}>
                      <span style={{ fontSize: 13, color: "var(--ink)", fontWeight: 500 }}>{s.name}</span>
                      <span style={{ fontSize: 12, color: "var(--ink-2)", lineHeight: 1.4 }}>{s.note}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Completion / input issues */}
            <div>
              <SectionHead kicker="Completion & input" title="Separate from academic weakness" />
              <div className="bj-card" style={{ padding: 16 }}>
                <div className="bj-row" style={{ justifyContent: "space-between", padding: "6px 0" }}>
                  <span style={{ fontSize: 13, color: "var(--ink-2)" }}>Did not submit</span>
                  <div className="bj-row" style={{ gap: 8 }}>
                    <Pill tone="clay">6 students</Pill>
                    <span className="bj-mono" style={{ fontSize: 11, color: "var(--ink-3)" }}>Imran, Fariha, +4</span>
                  </div>
                </div>
                <div className="bj-row bj-hair-t" style={{ justifyContent: "space-between", padding: "10px 0" }}>
                  <span style={{ fontSize: 13, color: "var(--ink-2)" }}>Blank inside submission</span>
                  <Pill tone="straw">4 students · 9 questions</Pill>
                </div>
                <div className="bj-row bj-hair-t" style={{ justifyContent: "space-between", padding: "10px 0 6px" }}>
                  <span style={{ fontSize: 13, color: "var(--ink-2)" }}>Unreadable answer photo</span>
                  <Pill tone="straw">2 students</Pill>
                </div>
              </div>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}

Object.assign(window, { WebHome, WebDiagnosis });
