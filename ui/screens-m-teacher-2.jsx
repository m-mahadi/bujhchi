// Bujhchi — Mobile · Teacher (part 2)
// Assignment flow, Class Diagnosis (deep), drill-down, per-question, full results,
// Student Progress, Batch Progress, Top-up, Plan expired, Notifications, Settings.

// Shared mock data
const M_WEAK = [
  { topic: "Moments & equilibrium", sub: "Missing units in final answer", count: 14, qs: ["Q3","Q5"], tone: "clay",
    pattern: "Most had the correct calculation but dropped the final unit on torque values." },
  { topic: "Newton's laws", sub: "Reaction pairs omitted in free-body diagrams", count: 9, qs: ["Q2"], tone: "clay",
    pattern: "Students drew the applied force but missed the equal-opposite reaction." },
  { topic: "Momentum", sub: "Vector direction not preserved", count: 7, qs: ["Q5(b)","Q5(c)"], tone: "clay",
    pattern: "Magnitudes correct, but sign convention dropped in 2-D collisions." },
];

const M_ATTENTION = [
  { name: "Zayd Chowdhury",  reason: "11/40 — weakest on Newton's laws this batch.", marks: "11/40", tone: "clay" },
  { name: "Imran Khan",      reason: "Did not submit. Missed previous assignment too.", marks: "—", tone: "clay" },
  { name: "Faiza Akter",     reason: "5/40 — three questions left blank.", marks: "5/40", tone: "clay" },
];

const M_NOTABLE = [
  { name: "Ayesha Rahman", note: "37/40. Only student to fully resolve 2-D momentum." },
  { name: "Nadia Hossain", note: "Up from 18/40 → 31/40 across the last two assignments." },
];

// ─── Assignment list ────────────────────────────────────────────────
function MTeacherAssignList() {
  const items = [
    { t: "Mechanics — Forces & Motion", batch: "AS Physics", when: "Closed · 2h ago", state: "ready",  sub: "31/38", avg: "65%", n: 5 },
    { t: "Capacitance",                  batch: "A2 Physics", when: "Closed · Mon",    state: "held",   sub: "21/24", avg: "—",   n: 6 },
    { t: "Thermal Physics — Heat Transfer", batch: "O-Level", when: "Closed · yesterday", state: "ready",  sub: "39/41", avg: "60%", n: 4 },
    { t: "Electric circuits — KVL",      batch: "AS Physics", when: "Open · 2 days",    state: "open",   sub: "18/38", avg: "—",   n: 5 },
    { t: "Newton's laws",                batch: "AS Physics", when: "Closed · May 12",  state: "read",   sub: "33/38", avg: "58%", n: 4 },
  ];
  const stateMap = {
    ready: { tone: "sage", label: "Diagnosis ready" },
    held:  { tone: "straw", label: "Held · top up" },
    open:  { tone: "ink", label: "Open" },
    read:  { tone: "ghost", label: "Read" },
  };
  return (
    <IOSDevice title={null}>
      <div className="mob mob-screen" style={{ paddingBottom: 24 }}>
        <MNav
          title="Assignments"
          sub="28 total · 3 to read · 1 held"
          leading={<MBack label="Home" />}
          trailing={<MIconBtn>+</MIconBtn>}
        />

        <div className="mob-col" style={{ padding: "0 16px", gap: 14 }}>
          <MSeg options={["All", "To read", "Open", "Drafts"]} value="All" />

          <div className="mob-col" style={{ gap: 10, marginTop: 6 }}>
            {items.map((a, i) => {
              const st = stateMap[a.state];
              return (
                <div key={i} className="mob-card" style={{
                  padding: 14,
                  background: a.state === "held" ? "oklch(0.985 0.022 75)" : "var(--m-surface)",
                }}>
                  <div className="mob-row" style={{ justifyContent: "space-between", marginBottom: 8 }}>
                    <span style={{ fontSize: 11, color: "var(--m-ink-3)", letterSpacing: 0.08, textTransform: "uppercase", fontWeight: 600 }}>{a.batch}</span>
                    <span style={{ fontSize: 11, color: "var(--m-ink-3)" }}>{a.when}</span>
                  </div>
                  <div className="mob-serif" style={{ fontSize: 16, fontWeight: 500, marginBottom: 6, lineHeight: 1.3 }}>{a.t}</div>
                  <div className="mob-row" style={{ justifyContent: "space-between" }}>
                    <div className="mob-row" style={{ gap: 12, fontSize: 11, color: "var(--m-ink-3)" }}>
                      <span>{a.n} questions</span>
                      <span>·</span>
                      <span>{a.sub} sub</span>
                      {a.avg !== "—" && <><span>·</span><span className="mob-num" style={{ color: "var(--m-ink-2)" }}>{a.avg}</span></>}
                    </div>
                    <MChip tone={st.tone}>{st.label}</MChip>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </IOSDevice>
  );
}

// ─── Assignment create (Android, full mobile flow on one screen) ────
function MTeacherAssignCreate() {
  return (
    <AndroidDevice title="New assignment" large={false}>
      <div className="mob" style={{ minHeight: "100%", padding: "8px 16px 100px" }}>
        {/* Step progress */}
        <div className="mob-row" style={{ gap: 6, marginBottom: 20 }}>
          {["Upload", "Confirm", "Publish"].map((s, i) => (
            <div key={i} className="mob-col" style={{ flex: 1, gap: 4 }}>
              <div style={{
                height: 3, borderRadius: 999,
                background: i <= 1 ? "var(--m-ink)" : "var(--m-hairline)",
              }} />
              <span style={{ fontSize: 10, color: i <= 1 ? "var(--m-ink)" : "var(--m-ink-3)", fontWeight: i === 1 ? 600 : 400, letterSpacing: 0.08, textTransform: "uppercase" }}>{s}</span>
            </div>
          ))}
        </div>

        <h1 className="mob-serif" style={{ fontSize: 22, fontWeight: 500, marginBottom: 6 }}>Confirm questions</h1>
        <div className="mob-serif" style={{ fontSize: 13, color: "var(--m-ink-2)", lineHeight: 1.5, marginBottom: 20 }}>
          Bujhchi extracted 7 questions, 22 subparts. Pick what to assign.
        </div>

        <MGroupHeader>5 selected · 40 marks</MGroupHeader>
        <div className="mob-group">
          {[
            { n: "Q1", t: "Kinematics — distance vs displacement", m: 6, on: true },
            { n: "Q2", t: "Newton's third law — reaction pairs", m: 8, on: true, warn: true },
            { n: "Q3", t: "Moments about a pivot", m: 9, on: true },
            { n: "Q4", t: "Work, energy and power", m: 9, on: true },
            { n: "Q5", t: "Momentum in 1D / 2D collisions", m: 8, on: true },
            { n: "Q6", t: "Projectile motion (advanced)", m: 10, on: false },
            { n: "Q7", t: "Circular motion (out of topic)", m: 8, on: false },
          ].map((q, i) => (
            <div key={i} className="mob-row-item" style={{ opacity: q.on ? 1 : 0.55 }}>
              <div style={{
                width: 22, height: 22, borderRadius: 6,
                background: q.on ? "var(--m-ink)" : "transparent",
                border: q.on ? "1px solid var(--m-ink)" : "1.5px solid var(--m-hairline-strong)",
                color: q.on ? "var(--m-bg)" : "transparent",
                display: "grid", placeItems: "center", fontSize: 12, fontWeight: 700,
              }}>✓</div>
              <div className="mob-col" style={{ flex: 1, gap: 2 }}>
                <div className="mob-row" style={{ gap: 8, alignItems: "baseline" }}>
                  <span className="mob-mono" style={{ fontSize: 12, color: "var(--m-ink-3)" }}>{q.n}</span>
                  <span style={{ fontSize: 14 }}>{q.t}</span>
                </div>
                {q.warn && <span style={{ fontSize: 11, color: "var(--m-straw)" }}>Subpart split needs review</span>}
              </div>
              <span className="mob-serif mob-num" style={{ fontSize: 13, color: "var(--m-ink-2)" }}>{q.m}</span>
            </div>
          ))}
        </div>

        <div style={{ marginTop: 22, padding: 14, borderRadius: 12, background: "var(--m-surface-2)", border: "1px solid var(--m-hairline)" }}>
          <div className="mob-row" style={{ justifyContent: "space-between", fontSize: 13 }}>
            <span style={{ color: "var(--m-ink-3)" }}>Estimated max cost</span>
            <span className="mob-num">250 checks · max 50 students</span>
          </div>
        </div>

        {/* Bottom action bar */}
        <div style={{
          position: "absolute", left: 0, right: 0, bottom: 24,
          padding: "12px 16px",
          background: "var(--m-surface)", borderTop: "1px solid var(--m-hairline)",
          display: "flex", gap: 10,
        }}>
          <MBtn kind="ghost" style={{ flex: 1 }}>← Back</MBtn>
          <MBtn kind="ink" style={{ flex: 2 }}>Continue →</MBtn>
        </div>
      </div>
    </AndroidDevice>
  );
}

// ─── Class Diagnosis — deep (iOS) ───────────────────────────────────
function MTeacherDiagnosis() {
  return (
    <IOSDevice title={null}>
      <div className="mob mob-screen" style={{ paddingBottom: 28 }}>
        <div className="mob-row" style={{ padding: "12px 16px", justifyContent: "space-between" }}>
          <MBack label="AS Physics" />
          <MIconBtn>↗</MIconBtn>
        </div>

        <div style={{ padding: "0 18px" }}>
          {/* Assignment context */}
          <div className="mob-row" style={{ gap: 8, marginBottom: 6, flexWrap: "wrap" }}>
            <MChip tone="ghost">CIE 9702</MChip>
            <MChip tone="ink">Sat 4 PM · 38</MChip>
            <MChip tone="sage">Processed 2h ago</MChip>
          </div>
          <h1 className="mob-serif" style={{ fontSize: 26, fontWeight: 500, lineHeight: 1.15, marginBottom: 22 }}>
            Mechanics — Forces &amp; Motion
          </h1>

          {/* DIAGNOSIS HERO */}
          <div style={{ paddingBottom: 22, borderBottom: "1px solid var(--m-hairline)" }}>
            <div style={{ fontSize: 11, letterSpacing: 0.12, textTransform: "uppercase", color: "var(--m-ink-3)", fontWeight: 600, marginBottom: 10 }}>
              What Bujhchi noticed
            </div>
            <div className="mob-serif" style={{ fontSize: 22, lineHeight: 1.3, color: "var(--m-ink)", textWrap: "pretty", fontWeight: 400 }}>
              Most of the batch handled the calculation method, but <span style={{ background: "linear-gradient(transparent 60%, var(--m-clay-soft) 60%)" }}>14 students lost marks on final-answer details</span> — especially missing units.
            </div>

            <div className="mob-row" style={{ marginTop: 22, gap: 14, alignItems: "center" }}>
              <MRing value={26} max={40} size={76} thickness={5}
                label={<><span style={{ fontSize: 18 }}>26</span><span style={{ fontSize: 11, color: "var(--m-ink-3)" }}>/40</span></>} />
              <div className="mob-col" style={{ flex: 1, gap: 8 }}>
                <div className="mob-row" style={{ gap: 6, fontSize: 12 }}>
                  <span className="mob-num" style={{ color: "var(--m-ink)" }}>65%</span>
                  <span style={{ color: "var(--m-ink-3)" }}>average</span>
                </div>
                <div className="mob-row" style={{ gap: 14, fontSize: 12 }}>
                  <span><span className="mob-num">31</span> sub</span>
                  <span style={{ color: "var(--m-clay)" }}><span className="mob-num">6</span> miss</span>
                  <span style={{ color: "var(--m-straw)" }}><span className="mob-num">2</span> UR</span>
                </div>
                <MDist buckets={[1,2,4,5,7,6,4,2]} width={220} height={28} />
              </div>
            </div>
          </div>
        </div>

        {/* Top weak points */}
        <div style={{ padding: "22px 18px 0" }}>
          <MGroupHeader action="See all">Top weak points</MGroupHeader>
          <div className="mob-col" style={{ gap: 12 }}>
            {M_WEAK.map((w, i) => (
              <div key={i} className="mob-card" style={{ padding: 14 }}>
                <div className="mob-row" style={{ justifyContent: "space-between", marginBottom: 6 }}>
                  <span className="mob-serif" style={{ fontSize: 15, fontWeight: 500 }}>{w.topic}</span>
                  <span className="mob-serif mob-num" style={{ fontSize: 18, color: "var(--m-clay)" }}>{w.count}</span>
                </div>
                <div style={{ fontSize: 12, color: "var(--m-ink-3)", marginBottom: 8 }}>{w.sub}</div>
                <MFreq count={w.count} total={31} tone={w.tone} width="100%" />
                <div className="mob-serif" style={{ fontSize: 13, color: "var(--m-ink-2)", marginTop: 10, lineHeight: 1.5 }}>{w.pattern}</div>
                <div className="mob-row" style={{ marginTop: 10, gap: 6 }}>
                  {w.qs.map((q, j) => <MChip key={j} tone="ghost">{q}</MChip>)}
                  <span style={{ flex: 1 }} />
                  <span style={{ fontSize: 12, color: "var(--m-accent)", fontWeight: 500 }}>Drill in ›</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Students to check */}
        <div style={{ padding: "22px 18px 0" }}>
          <MGroupHeader>Students to check in with</MGroupHeader>
          <div className="mob-group">
            {M_ATTENTION.map((s, i) => (
              <div key={i} className="mob-row-item">
                <MInitials name={s.name} size={36} tone={s.tone} />
                <div className="mob-col" style={{ flex: 1, gap: 2 }}>
                  <span style={{ fontSize: 14, fontWeight: 500 }}>{s.name}</span>
                  <span style={{ fontSize: 12, color: "var(--m-ink-2)", lineHeight: 1.35 }}>{s.reason}</span>
                </div>
                <span className="mob-serif mob-num" style={{ fontSize: 13, color: s.tone === "straw" ? "var(--m-ink-3)" : "var(--m-ink)" }}>{s.marks}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Notable performance */}
        <div style={{ padding: "22px 18px 0" }}>
          <MGroupHeader>Notable performance</MGroupHeader>
          <div className="mob-group">
            {M_NOTABLE.map((s, i) => (
              <div key={i} className="mob-row-item">
                <MInitials name={s.name} size={36} tone="sage" />
                <div className="mob-col" style={{ flex: 1, gap: 2 }}>
                  <span style={{ fontSize: 14, fontWeight: 500 }}>{s.name}</span>
                  <span style={{ fontSize: 12, color: "var(--m-ink-2)", lineHeight: 1.35 }}>{s.note}</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Recommended focus */}
        <div style={{ padding: "22px 18px 0" }}>
          <div style={{ padding: 18, borderRadius: 14, background: "var(--m-surface-2)", border: "1px solid var(--m-hairline)" }}>
            <div style={{ fontSize: 11, letterSpacing: 0.12, textTransform: "uppercase", color: "var(--m-ink-3)", fontWeight: 600, marginBottom: 8 }}>Recommended next focus</div>
            <div className="mob-serif" style={{ fontSize: 16, lineHeight: 1.4, marginBottom: 6 }}>Final-answer units in moment and momentum problems.</div>
            <div style={{ fontSize: 12, color: "var(--m-ink-3)" }}>Based on 14 students across Q3 and Q5.</div>
          </div>
        </div>
      </div>
    </IOSDevice>
  );
}

// ─── Weak-point drill-down ──────────────────────────────────────────
function MTeacherDrilldown() {
  return (
    <IOSDevice title={null}>
      <div className="mob mob-screen" style={{ paddingBottom: 24 }}>
        <div className="mob-row" style={{ padding: "12px 16px", justifyContent: "space-between" }}>
          <MBack label="Diagnosis" />
          <MIconBtn>↗</MIconBtn>
        </div>

        <div className="mob-col" style={{ padding: "0 18px", gap: 20 }}>
          <div className="mob-col" style={{ gap: 8 }}>
            <div className="mob-row" style={{ gap: 6 }}>
              <MChip tone="ink">Moments & equilibrium</MChip>
              <MChip tone="clay">14 of 31</MChip>
            </div>
            <h1 className="mob-serif" style={{ fontSize: 24, fontWeight: 500, lineHeight: 1.2 }}>Missing units in the final answer</h1>
            <div className="mob-serif" style={{ fontSize: 14, color: "var(--m-ink-2)", lineHeight: 1.5 }}>
              Most had the correct method. The marks were lost on the last step.
            </div>
          </div>

          {/* Selected answer */}
          <div className="mob-card" style={{ padding: 16 }}>
            <div className="mob-row" style={{ gap: 10, marginBottom: 12 }}>
              <MInitials name="Zayd Chowdhury" size={32} tone="accent" />
              <div className="mob-col" style={{ flex: 1, gap: 2 }}>
                <span style={{ fontSize: 14, fontWeight: 500 }}>Zayd Chowdhury</span>
                <span style={{ fontSize: 11, color: "var(--m-ink-3)" }}>Q3(b) · Moments about A</span>
              </div>
              <MMarkBadge value={2} max={3} tone="clay" size={44} />
            </div>

            <MPhoto label="ANSWER · IMG_4128" h={200} />

            <div className="mob-col" style={{ gap: 6, marginTop: 12 }}>
              {[
                { l: "Identifies pivot and perpendicular distance", m: "1/1", tone: "sage" },
                { l: "Calculates F × d correctly", m: "1/1", tone: "sage" },
                { l: "Final answer with unit (N m)", m: "0/1", tone: "clay" },
              ].map((r, i) => (
                <div key={i} className="mob-row" style={{ gap: 10, padding: "8px 0" }}>
                  <span className={`mob-dot ${r.tone}`} style={{ marginTop: 5 }} />
                  <span style={{ flex: 1, fontSize: 13, color: "var(--m-ink-2)" }}>{r.l}</span>
                  <span className="mob-serif mob-num" style={{ fontSize: 13, color: r.tone === "clay" ? "var(--m-clay)" : "var(--m-sage)" }}>{r.m}</span>
                </div>
              ))}
            </div>

            <div style={{ marginTop: 10, padding: 12, background: "var(--m-bg-2)", borderRadius: 10, borderLeft: "2px solid var(--m-accent)" }}>
              <div style={{ fontSize: 10, letterSpacing: 0.12, textTransform: "uppercase", color: "var(--m-ink-3)", fontWeight: 600, marginBottom: 4 }}>Feedback shown to student</div>
              <div className="mob-serif" style={{ fontSize: 13, color: "var(--m-ink)", lineHeight: 1.5 }}>
                Method and calculation correct — moment is 24. Mark scheme requires the unit (N m) for the final answer.
              </div>
            </div>
          </div>

          {/* Other affected */}
          <div>
            <MGroupHeader action="See all 14">Other affected · jump to</MGroupHeader>
            <div className="mob-group">
              {[
                { n: "Tahsin Karim",  q: "Q5",     k: "Forgot N m on torque." },
                { n: "Rafiq Ahmed",   q: "Q3, Q5", k: "Numeric only." },
                { n: "Maya Begum",    q: "Q5",     k: "Wrote 'kg·m'." },
                { n: "Nadia Hossain", q: "Q3",     k: "Missing unit." },
              ].map((s, i) => (
                <div key={i} className="mob-row-item">
                  <MInitials name={s.n} size={32} />
                  <div className="mob-col" style={{ flex: 1, gap: 2 }}>
                    <span style={{ fontSize: 14 }}>{s.n}</span>
                    <span style={{ fontSize: 11, color: "var(--m-ink-3)" }}>{s.k}</span>
                  </div>
                  <span className="mob-mono" style={{ fontSize: 11, color: "var(--m-ink-3)" }}>{s.q}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </IOSDevice>
  );
}

// ─── Full Results ───────────────────────────────────────────────────
function MTeacherFullResults() {
  const rows = [
    { n: "Ayesha Rahman",   m: "37/40", pct: 93, tone: "sage" },
    { n: "Tahsin Karim",    m: "32/40", pct: 80, tone: "sage" },
    { n: "Rafiq Ahmed",     m: "27/40", pct: 68, tone: "ink"  },
    { n: "Nadia Hossain",   m: "31/40", pct: 78, tone: "sage" },
    { n: "Maya Begum",      m: "24/40", pct: 60, tone: "ink"  },
    { n: "Reza Mahmud",     m: "23/40", pct: 58, tone: "straw" },
    { n: "Lubna Akhtar",    m: "16/40", pct: 40, tone: "clay" },
    { n: "Zayd Chowdhury",  m: "11/40", pct: 28, tone: "clay" },
    { n: "Faiza Akter",     m: "5/40",  pct: 13, tone: "clay" },
    { n: "Sara Iqbal",      m: "UR",    pct: null, tone: "straw", state: "Unreadable" },
    { n: "Imran Khan",      m: "—",     pct: null, tone: "clay", state: "Did not submit" },
    { n: "Fariha Akhtar",   m: "—",     pct: null, tone: "clay", state: "Did not submit" },
  ];
  return (
    <IOSDevice title={null}>
      <div className="mob mob-screen" style={{ paddingBottom: 24 }}>
        <div className="mob-row" style={{ padding: "12px 16px", justifyContent: "space-between" }}>
          <MBack label="Diagnosis" />
          <MIconBtn>Filter</MIconBtn>
        </div>

        <div className="mob-col" style={{ padding: "0 18px", gap: 14 }}>
          <h1 className="mob-serif" style={{ fontSize: 24, fontWeight: 500 }}>Full Results</h1>
          <div className="mob-row" style={{ gap: 14, fontSize: 11, color: "var(--m-ink-3)" }}>
            <span>31 of 38</span>
            <span>·</span>
            <span>Average <span className="mob-num" style={{ color: "var(--m-ink-2)" }}>26/40</span></span>
            <span>·</span>
            <span>65%</span>
          </div>

          <MSeg options={["By total", "By question", "Status"]} value="By total" />

          <div className="mob-group" style={{ marginTop: 4 }}>
            {rows.map((r, i) => (
              <div key={i} className="mob-row-item" style={{
                background: r.state === "Did not submit" ? "oklch(0.985 0.012 28)" : "transparent",
              }}>
                <MInitials name={r.n} size={36} tone={r.tone === "ink" ? "ink" : r.tone} />
                <div className="mob-col" style={{ flex: 1, gap: 2 }}>
                  <span style={{ fontSize: 14 }}>{r.n}</span>
                  {r.state ? (
                    <span style={{ fontSize: 11, color: r.state === "Unreadable" ? "var(--m-straw)" : "var(--m-clay)" }}>{r.state}</span>
                  ) : (
                    <div style={{ width: 100, marginTop: 4 }}><MFreq count={r.pct} total={100} tone={r.tone === "ink" ? "accent" : r.tone} width="100%" /></div>
                  )}
                </div>
                <div className="mob-col" style={{ alignItems: "flex-end", gap: 2 }}>
                  <span className="mob-serif mob-num" style={{ fontSize: 15, color: r.m === "—" || r.m === "UR" ? "var(--m-ink-3)" : `var(--m-${r.tone})` }}>{r.m}</span>
                  {r.pct !== null && <span className="mob-mono" style={{ fontSize: 10, color: "var(--m-ink-3)" }}>{r.pct}%</span>}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </IOSDevice>
  );
}

// ─── Student Progress ───────────────────────────────────────────────
function MTeacherStudentProgress() {
  return (
    <IOSDevice title={null}>
      <div className="mob mob-screen" style={{ paddingBottom: 24 }}>
        <div className="mob-row" style={{ padding: "12px 16px", justifyContent: "space-between" }}>
          <MBack label="Students" />
          <MIconBtn>···</MIconBtn>
        </div>

        <div className="mob-col" style={{ padding: "0 18px", gap: 20 }}>
          <div className="mob-row" style={{ gap: 16, alignItems: "center" }}>
            <MInitials name="Nadia Hossain" size={68} />
            <div className="mob-col" style={{ gap: 4, flex: 1 }}>
              <h1 className="mob-serif" style={{ fontSize: 22, fontWeight: 500, lineHeight: 1.15 }}>Nadia Hossain</h1>
              <span style={{ fontSize: 12, color: "var(--m-ink-3)" }}>AS Physics · joined 12 Mar</span>
              <span style={{ fontSize: 12, color: "var(--m-ink-3)" }}>5 assignments · 0 missed</span>
            </div>
          </div>

          <div className="mob-serif" style={{ fontSize: 15, color: "var(--m-ink-2)", lineHeight: 1.5, textWrap: "pretty" }}>
            Recurring weak area: free-body diagrams. Strong recovery on the latest assignment — up from 45% to 78% after a noticeable dip.
          </div>

          {/* Trend */}
          <div className="mob-card" style={{ padding: 18 }}>
            <div className="mob-row" style={{ justifyContent: "space-between", marginBottom: 4 }}>
              <span className="mob-serif mob-num" style={{ fontSize: 22, fontWeight: 500 }}>78%</span>
              <MChip tone="sage">+33 pts</MChip>
            </div>
            <span style={{ fontSize: 11, color: "var(--m-ink-3)" }}>Latest · Forces & Motion</span>
            <div style={{ marginTop: 14 }}>
              <MSpark data={[
                { x: "Apr 5",  y: 0.42 },
                { x: "Apr 19", y: 0.50 },
                { x: "May 3",  y: 0.55 },
                { x: "May 12", y: 0.45 },
                { x: "May 19", y: 0.78 },
              ]} width={300} height={90} tone="accent" />
              <div className="mob-row" style={{ justifyContent: "space-between", marginTop: 10, fontFamily: "var(--m-mono)", fontSize: 10, color: "var(--m-ink-3)" }}>
                {["Apr 5","Apr 19","May 3","May 12","May 19"].map((x, i) => <span key={i}>{x}</span>)}
              </div>
            </div>
          </div>

          {/* Repeated weak areas */}
          <div>
            <MGroupHeader>Repeated weak areas</MGroupHeader>
            <div className="mob-group">
              {[
                { t: "Free-body diagrams", r: "Missing reaction pairs", c: 3 },
                { t: "Moments",            r: "Missing units",          c: 2 },
                { t: "Sig figs",           r: "Inconsistent rounding",  c: 2 },
              ].map((w, i) => (
                <div key={i} className="mob-row-item">
                  <div className="mob-col" style={{ flex: 1, gap: 2 }}>
                    <span className="mob-serif" style={{ fontSize: 14, fontWeight: 500 }}>{w.t}</span>
                    <span style={{ fontSize: 11, color: "var(--m-ink-3)" }}>{w.r}</span>
                  </div>
                  <MChip tone="clay">{w.c}x</MChip>
                </div>
              ))}
            </div>
          </div>

          {/* Assignments */}
          <div>
            <MGroupHeader>Assignments · 5</MGroupHeader>
            <div className="mob-group">
              {[
                { t: "Forces & Motion", d: "May 19", m: "31/40", p: 78, tone: "sage" },
                { t: "Newton's laws",   d: "May 12", m: "18/40", p: 45, tone: "clay" },
                { t: "Kinematics 2D",   d: "May 3",  m: "22/40", p: 55, tone: "straw" },
                { t: "Kinematics 1D",   d: "Apr 19", m: "20/40", p: 50, tone: "straw" },
                { t: "Vectors & Scalars", d: "Apr 5", m: "17/40", p: 42, tone: "clay" },
              ].map((a, i) => (
                <div key={i} className="mob-row-item">
                  <div className="mob-col" style={{ flex: 1, gap: 2 }}>
                    <span style={{ fontSize: 14 }}>{a.t}</span>
                    <span className="mob-mono" style={{ fontSize: 11, color: "var(--m-ink-3)" }}>{a.d}</span>
                  </div>
                  <div className="mob-col" style={{ alignItems: "flex-end", gap: 2 }}>
                    <span className="mob-serif mob-num" style={{ fontSize: 14, color: `var(--m-${a.tone})` }}>{a.m}</span>
                    <span className="mob-mono" style={{ fontSize: 10, color: "var(--m-ink-3)" }}>{a.p}%</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </IOSDevice>
  );
}

// ─── Batch Progress ─────────────────────────────────────────────────
function MTeacherBatchProgress() {
  return (
    <IOSDevice title={null}>
      <div className="mob mob-screen" style={{ paddingBottom: 24 }}>
        <MNav
          title="Batch progress"
          sub="AS Physics · 5 assignments"
          leading={<MBack label="AS Physics" />}
          trailing={<MIconBtn>↗</MIconBtn>}
        />

        <div className="mob-col" style={{ padding: "0 16px", gap: 20 }}>
          <div className="mob-serif" style={{ fontSize: 15, color: "var(--m-ink-2)", lineHeight: 1.5, padding: "0 2px", textWrap: "pretty" }}>
            Across five assignments, this batch keeps losing marks on final-answer details — especially units. Newton's laws was the only dip; the batch recovered on the latest one.
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
            <MStatTile label="Avg" value="62%" />
            <MStatTile label="Students" value="38" />
            <MStatTile label="Recurring" value="4" tone="clay" />
          </div>

          <div>
            <MGroupHeader>Recurring weak areas</MGroupHeader>
            <div className="mob-col" style={{ gap: 10 }}>
              {[
                { t: "Missing units in final answer", app: 4, last: "May 19" },
                { t: "Free-body diagrams incomplete",  app: 3, last: "May 12" },
                { t: "Sig figs inconsistent",          app: 3, last: "May 19" },
                { t: "Vector direction lost",          app: 2, last: "May 19" },
              ].map((r, i) => (
                <div key={i} className="mob-card" style={{ padding: 14 }}>
                  <div className="mob-row" style={{ justifyContent: "space-between", marginBottom: 8 }}>
                    <div className="mob-col" style={{ gap: 2, flex: 1 }}>
                      <span className="mob-serif" style={{ fontSize: 14, fontWeight: 500 }}>{r.t}</span>
                      <span style={{ fontSize: 11, color: "var(--m-ink-3)" }}>Last seen {r.last}</span>
                    </div>
                    <MChip tone="clay">{r.app} of 5</MChip>
                  </div>
                  {/* timeline */}
                  <div className="mob-row" style={{ gap: 3, marginTop: 4 }}>
                    {[...Array(5)].map((_, j) => {
                      const present = j < r.app;
                      return (
                        <div key={j} style={{ flex: 1, height: 14, borderRadius: 3,
                          background: present ? "var(--m-clay)" : "var(--m-surface-2)",
                          border: present ? "1px solid var(--m-clay)" : "1px solid var(--m-hairline)" }} />
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div>
            <MGroupHeader>Completion · repeated missed work</MGroupHeader>
            <div className="mob-group">
              {[
                { n: "Imran Khan",   miss: 4 },
                { n: "Fariha Akhtar", miss: 3 },
                { n: "Lubna Akhtar",  miss: 2 },
              ].map((s, i) => (
                <div key={i} className="mob-row-item">
                  <MInitials name={s.n} size={32} tone="clay" />
                  <div className="mob-col" style={{ flex: 1, gap: 2 }}>
                    <span style={{ fontSize: 14 }}>{s.n}</span>
                    <span style={{ fontSize: 11, color: "var(--m-ink-3)" }}>{s.miss} of 5 not submitted</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </IOSDevice>
  );
}

// ─── Top-up · action sheet ──────────────────────────────────────────
function MTeacherTopUp() {
  const packs = [
    { credits: 500,   price: 1000, per: 2.00 },
    { credits: 1500,  price: 2700, per: 1.80, popular: true },
    { credits: 3000,  price: 5100, per: 1.70 },
    { credits: 5000,  price: 8000, per: 1.60 },
  ];
  return (
    <IOSDevice title={null}>
      <div className="mob mob-screen" style={{ position: "relative", overflow: "hidden", height: "100%" }}>
        {/* Backdrop dimmed */}
        <div style={{ opacity: 0.3, padding: "16px" }}>
          <h1 className="mob-serif" style={{ fontSize: 24 }}>A2 · Capacitance</h1>
          <div style={{ fontSize: 12, color: "var(--m-ink-3)" }}>21 of 24 submitted · held</div>
        </div>
        <div style={{ position: "absolute", inset: 0, background: "oklch(0.22 0.008 80 / 0.4)" }} />

        {/* Bottom sheet */}
        <div style={{
          position: "absolute", bottom: 0, left: 0, right: 0,
          background: "var(--m-surface)",
          borderTopLeftRadius: 24, borderTopRightRadius: 24,
          padding: "10px 0 28px",
          maxHeight: "85%", overflow: "auto",
          boxShadow: "0 -10px 30px oklch(0.22 0.008 80 / 0.15)",
        }}>
          <div style={{ width: 36, height: 4, borderRadius: 999, background: "var(--m-hairline-strong)", margin: "0 auto 14px" }} />

          <div className="mob-col" style={{ padding: "0 18px", gap: 14 }}>
            <div className="mob-col" style={{ gap: 4 }}>
              <span style={{ fontSize: 11, letterSpacing: 0.12, textTransform: "uppercase", color: "var(--m-ink-3)", fontWeight: 600 }}>Top up</span>
              <h2 className="mob-serif" style={{ fontSize: 22, fontWeight: 500 }}>Add answer checks</h2>
            </div>

            <div style={{ padding: 12, borderRadius: 10, background: "oklch(0.97 0.025 75)", border: "1px solid oklch(0.86 0.06 75)" }}>
              <div style={{ fontSize: 12, color: "var(--m-ink)", lineHeight: 1.5 }}>
                <strong>Capacitance</strong> needs 42 more checks to release results. We recommend the 1,500 pack to cover your next assignment too.
              </div>
            </div>

            <div className="mob-col" style={{ gap: 10 }}>
              {packs.map((p, i) => (
                <div key={i} className="mob-row" style={{
                  padding: "14px 14px", borderRadius: 12, gap: 12,
                  background: i === 1 ? "var(--m-bg-2)" : "transparent",
                  border: i === 1 ? "1.5px solid var(--m-ink)" : "1px solid var(--m-hairline)",
                }}>
                  <div className="mob-col" style={{ flex: 1, gap: 4 }}>
                    <div className="mob-row" style={{ gap: 8, alignItems: "baseline" }}>
                      <span className="mob-serif mob-num" style={{ fontSize: 20, fontWeight: 500 }}>{p.credits.toLocaleString()}</span>
                      <span style={{ fontSize: 11, color: "var(--m-ink-3)" }}>checks</span>
                      {p.popular && <MChip tone="ink" style={{ fontSize: 9 }}>Recommended</MChip>}
                    </div>
                    <span className="mob-mono" style={{ fontSize: 11, color: "var(--m-ink-3)" }}>৳ {p.per.toFixed(2)} / check · 90-day expiry</span>
                  </div>
                  <span className="mob-serif mob-num" style={{ fontSize: 16, fontWeight: 500 }}>৳ {p.price.toLocaleString()}</span>
                </div>
              ))}
            </div>

            <div className="mob-card" style={{ padding: 12, background: "var(--m-bg-2)" }}>
              <div className="mob-row" style={{ justifyContent: "space-between", fontSize: 12 }}>
                <span style={{ color: "var(--m-ink-3)" }}>Balance after</span>
                <span className="mob-num">1,812 checks</span>
              </div>
            </div>

            <MBtn full kind="ink" style={{ marginTop: 4 }}>Pay ৳ 2,700</MBtn>
          </div>
        </div>
      </div>
    </IOSDevice>
  );
}

// ─── Plan expired ───────────────────────────────────────────────────
function MTeacherPlanExpired() {
  return (
    <IOSDevice title={null}>
      <div className="mob mob-screen" style={{ paddingBottom: 24, display: "flex", flexDirection: "column" }}>
        <div className="mob-row" style={{ padding: "12px 16px" }}>
          <MLogo size={17} />
        </div>

        <div style={{ padding: "0 20px", flex: 1, display: "flex", flexDirection: "column", justifyContent: "center" }}>
          <MChip tone="clay" style={{ alignSelf: "flex-start", marginBottom: 12 }}>Plan ended · 20 May</MChip>
          <h1 className="mob-serif" style={{ fontSize: 30, fontWeight: 500, lineHeight: 1.15, marginBottom: 12 }}>
            Your workspace is paused.
          </h1>
          <div className="mob-serif" style={{ fontSize: 15, color: "var(--m-ink-2)", lineHeight: 1.55, marginBottom: 24, textWrap: "pretty" }}>
            Nothing has been deleted. Your 4 batches, 28 assignments, and tracking history are all preserved. Renew to open them again.
          </div>

          <div className="mob-card" style={{ padding: 18, marginBottom: 18 }}>
            <div className="mob-row" style={{ justifyContent: "space-between", marginBottom: 14 }}>
              <span className="mob-serif" style={{ fontSize: 18, fontWeight: 500 }}>Renew · 30 days</span>
              <span className="mob-serif mob-num" style={{ fontSize: 22 }}>৳ 2,000</span>
            </div>
            <div className="mob-col" style={{ gap: 8, paddingTop: 12, borderTop: "1px solid var(--m-hairline)", fontSize: 12 }}>
              <div className="mob-row" style={{ justifyContent: "space-between" }}><span style={{ color: "var(--m-ink-3)" }}>New period</span><span>21 May → 20 Jun</span></div>
              <div className="mob-row" style={{ justifyContent: "space-between" }}><span style={{ color: "var(--m-ink-3)" }}>Included checks</span><span className="mob-num">500</span></div>
              <div className="mob-row" style={{ justifyContent: "space-between" }}><span style={{ color: "var(--m-ink-3)" }}>Carry-over top-ups</span><span className="mob-num">+1,200</span></div>
            </div>
          </div>

          <div className="mob-card" style={{ padding: 14, background: "var(--m-bg-2)" }}>
            <div className="mob-col" style={{ gap: 8 }}>
              <span style={{ fontSize: 11, letterSpacing: 0.12, textTransform: "uppercase", color: "var(--m-ink-3)", fontWeight: 600 }}>While paused</span>
              <div className="mob-col" style={{ gap: 6, fontSize: 12, color: "var(--m-ink-2)" }}>
                <div className="mob-row" style={{ gap: 8 }}><span style={{ width: 4, height: 4, borderRadius: 999, background: "var(--m-ink-3)" }} />Students see "Awaiting teacher processing"</div>
                <div className="mob-row" style={{ gap: 8 }}><span style={{ width: 4, height: 4, borderRadius: 999, background: "var(--m-ink-3)" }} />1 batch held with 84 submissions waiting</div>
                <div className="mob-row" style={{ gap: 8 }}><span style={{ width: 4, height: 4, borderRadius: 999, background: "var(--m-ink-3)" }} />Top-ups still counting toward 90-day expiry</div>
              </div>
            </div>
          </div>
        </div>

        <div style={{ padding: "16px 20px" }}>
          <MBtn full kind="ink">Renew and unlock workspace</MBtn>
        </div>
      </div>
    </IOSDevice>
  );
}

// ─── Notifications ─────────────────────────────────────────────────
function MTeacherNotifications() {
  const items = [
    { kind: "diagnosis", t: "Mechanics — Forces & Motion is ready", s: "Class Diagnosis available · AS Physics", when: "2h", unread: true, tone: "sage" },
    { kind: "held",      t: "A2 Physics · Capacitance is held",      s: "Top up 42 more checks to release results", when: "5h", unread: true, tone: "straw" },
    { kind: "join",      t: "3 students requested to join",          s: "AS Physics — Saturday 4 PM",                 when: "Yesterday", unread: true, tone: "ink" },
    { kind: "diagnosis", t: "Thermal Physics ready",                  s: "Class Diagnosis · O-Level Physics",         when: "Yesterday", unread: false, tone: "sage" },
    { kind: "renewal",   t: "Plan renews in 19 days",                  s: "৳ 2,000 · 20 Jun",                          when: "2d",  unread: false, tone: "ink" },
    { kind: "share",     t: "Nadia shared a self-practice result",   s: "9702/22 ON 2023 · 42/60",                    when: "3d",  unread: false, tone: "ink" },
  ];
  return (
    <IOSDevice title={null}>
      <div className="mob mob-screen" style={{ paddingBottom: 24 }}>
        <MNav
          title="Notifications"
          sub="3 unread"
          leading={<MBack label="Home" />}
          trailing={<MIconBtn>Mark all read</MIconBtn>}
        />

        <div className="mob-col" style={{ padding: "0 16px", gap: 14 }}>
          <MSeg options={["All", "Diagnosis", "Held", "Joins"]} value="All" />
          <div className="mob-group">
            {items.map((n, i) => (
              <div key={i} className="mob-row-item" style={{ alignItems: "flex-start", paddingTop: 14, paddingBottom: 14 }}>
                <div style={{
                  width: 36, height: 36, borderRadius: 10,
                  background: `var(--m-${n.tone}-soft)`,
                  display: "grid", placeItems: "center",
                  fontSize: 16, color: `var(--m-${n.tone})`,
                  flexShrink: 0,
                }}>
                  {n.kind === "diagnosis" ? "◇"
                    : n.kind === "held" ? "!"
                    : n.kind === "join" ? "+"
                    : n.kind === "renewal" ? "↻"
                    : "↗"}
                </div>
                <div className="mob-col" style={{ flex: 1, gap: 3 }}>
                  <div className="mob-row" style={{ gap: 8 }}>
                    <span style={{ fontSize: 14, fontWeight: n.unread ? 500 : 400 }}>{n.t}</span>
                    {n.unread && <span style={{ width: 6, height: 6, borderRadius: 999, background: "var(--m-accent)" }} />}
                  </div>
                  <span style={{ fontSize: 12, color: "var(--m-ink-2)", lineHeight: 1.4 }}>{n.s}</span>
                </div>
                <span style={{ fontSize: 11, color: "var(--m-ink-3)" }}>{n.when}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </IOSDevice>
  );
}

// ─── Settings ──────────────────────────────────────────────────────
function MTeacherSettings() {
  return (
    <IOSDevice title={null}>
      <div className="mob mob-screen" style={{ paddingBottom: 24 }}>
        <MNav
          title="Settings"
          sub={null}
          leading={<MBack label="Home" />}
          trailing={null}
          large={true}
        />

        <div className="mob-col" style={{ padding: "0 16px", gap: 22 }}>
          {/* Profile card */}
          <div className="mob-card" style={{ padding: 18 }}>
            <div className="mob-row" style={{ gap: 14, alignItems: "center" }}>
              <MInitials name="Tahmid Hasan" size={56} />
              <div className="mob-col" style={{ gap: 2, flex: 1 }}>
                <span className="mob-serif" style={{ fontSize: 18, fontWeight: 500 }}>Tahmid Hasan</span>
                <span style={{ fontSize: 12, color: "var(--m-ink-3)" }}>tahmid@bujhchi.app</span>
              </div>
              <span style={{ fontSize: 12, color: "var(--m-accent)", fontWeight: 500 }}>Edit</span>
            </div>
          </div>

          {/* Plan */}
          <div>
            <MGroupHeader>Plan & billing</MGroupHeader>
            <div className="mob-group">
              <MListRow leading={<span style={{ width: 28, height: 28, borderRadius: 8, background: "var(--m-accent-soft)", color: "var(--m-accent)", display: "grid", placeItems: "center", fontSize: 14, fontWeight: 600 }}>৳</span>}
                label="30-day plan" sub="Renews 20 Jun · ৳ 2,000"
                trailing={<MChip tone="sage">Active</MChip>} />
              <MListRow leading={<span style={{ width: 28, height: 28, borderRadius: 8, background: "var(--m-surface-2)", display: "grid", placeItems: "center", fontSize: 13 }}>✓</span>}
                label="Answer checks" sub="312 left · 1,200 top-up expires Aug 19"
                trailing={<span className="mob-serif mob-num" style={{ fontSize: 14 }}>1,512</span>} />
              <MListRow label="Payment methods" sub="bKash · 01XXX XX1234" />
              <MListRow label="Receipts & history" />
            </div>
          </div>

          {/* Workspace */}
          <div>
            <MGroupHeader>Workspace</MGroupHeader>
            <div className="mob-group">
              <MListRow label="Batches" sub="4 active · 103 students" />
              <MListRow label="Default subject" sub="Physics · CIE 9702" />
              <MListRow label="Notifications" sub="In-app only" />
            </div>
          </div>

          {/* Account */}
          <div>
            <MGroupHeader>Account</MGroupHeader>
            <div className="mob-group">
              <MListRow label="Change password" />
              <MListRow label="Connected accounts" sub="Google" />
              <MListRow label="Privacy" />
            </div>
          </div>

          <div>
            <MGroupHeader>About</MGroupHeader>
            <div className="mob-group">
              <MListRow label="Help & support" />
              <MListRow label="Terms · Privacy" />
              <MListRow label="Version" trailing={<span className="mob-mono" style={{ fontSize: 12, color: "var(--m-ink-3)" }}>1.0.0 · b14</span>} chevron={false} />
            </div>
          </div>

          <div>
            <div className="mob-group">
              <MListRow label="Sign out" danger chevron={false} />
            </div>
          </div>
        </div>
      </div>
    </IOSDevice>
  );
}

Object.assign(window, {
  MTeacherAssignList, MTeacherAssignCreate,
  MTeacherDiagnosis, MTeacherDrilldown, MTeacherFullResults,
  MTeacherStudentProgress, MTeacherBatchProgress,
  MTeacherTopUp, MTeacherPlanExpired, MTeacherNotifications, MTeacherSettings,
});
