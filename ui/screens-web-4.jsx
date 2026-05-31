// Bujhchi — Web screens, part 4
// Teacher onboarding · Plan activation · Batch detail · Top-up · Plan expired

// ─── Onboarding · the "fast-forward" reveal (Journey 1) ──────────────
function WebOnboarding() {
  return (
    <div className="bj" style={{ width: 1320, height: 820, display: "flex", flexDirection: "column" }}>
      {/* Minimal chrome — no real workspace yet */}
      <div className="bj-row bj-hair-b" style={{ height: 56, padding: "0 28px", background: "var(--surface)", justifyContent: "space-between" }}>
        <Logo size={17} />
        <div className="bj-row" style={{ gap: 14, fontSize: 12, color: "var(--ink-3)" }}>
          <span>Step 4 of 5 · Simulated walkthrough</span>
          <Btn kind="ghost" size="sm">Skip walkthrough</Btn>
        </div>
      </div>

      {/* Step rail */}
      <div className="bj-row bj-hair-b" style={{ padding: "12px 32px", gap: 32, background: "var(--bg-2)", fontSize: 12 }}>
        {[
          "Create batch", "Add students", "Send assignment",
          "Students submit", "Class Diagnosis revealed",
        ].map((s, i) => (
          <div key={i} className="bj-row" style={{ gap: 8 }}>
            <span style={{
              width: 18, height: 18, borderRadius: 999,
              background: i < 4 ? "var(--ink)" : "transparent",
              border: i < 4 ? "1px solid var(--ink)" : "1px solid var(--hairline-strong)",
              color: i < 4 ? "var(--bg)" : "var(--ink-3)",
              display: "grid", placeItems: "center", fontSize: 10, fontWeight: 600,
            }}>{i < 4 ? "✓" : i + 1}</span>
            <span style={{ color: i === 4 ? "var(--ink)" : "var(--ink-3)", fontWeight: i === 4 ? 500 : 400 }}>{s}</span>
          </div>
        ))}
      </div>

      <div style={{ flex: 1, display: "grid", gridTemplateColumns: "360px 1fr", minHeight: 0 }}>
        {/* Narration rail */}
        <aside style={{ padding: "32px 28px", background: "var(--bg-2)", borderRight: "1px solid var(--hairline)" }}>
          <div style={{ fontSize: 11, letterSpacing: 0.14, textTransform: "uppercase", color: "var(--ink-3)", fontWeight: 500, marginBottom: 14 }}>
            What just happened
          </div>
          <h1 className="bj-serif" style={{ fontSize: 26, fontWeight: 400, lineHeight: 1.2, letterSpacing: -0.01, marginBottom: 16 }}>
            A few weeks have passed.
          </h1>
          <div className="bj-serif" style={{ fontSize: 14, color: "var(--ink-2)", lineHeight: 1.55, textWrap: "pretty" }}>
            Your simulated batch has now done four assignments. Submissions are
            in, the deadline has passed, and Bujhchi has finished grading. This
            is what you'd see next — the first real moment that explains why
            Bujhchi exists.
          </div>
          <div style={{ marginTop: 22, padding: 14, background: "var(--surface)", borderRadius: 10, border: "1px solid var(--hairline)" }}>
            <div style={{ fontSize: 11, letterSpacing: 0.12, textTransform: "uppercase", color: "var(--ink-3)", fontWeight: 500, marginBottom: 6 }}>
              Notice
            </div>
            <div className="bj-serif" style={{ fontSize: 13, color: "var(--ink)", lineHeight: 1.5 }}>
              You did not write this diagnosis. Bujhchi assembled it from
              the answer images you'd otherwise be staring at one by one.
            </div>
          </div>

          <div className="bj-row" style={{ gap: 8, marginTop: 28 }}>
            <Btn kind="ghost" size="sm">← Back</Btn>
            <Btn kind="primary" size="sm" style={{ flex: 1, justifyContent: "center" }}>
              Continue to activation →
            </Btn>
          </div>
        </aside>

        {/* Simulated diagnosis */}
        <main style={{ overflow: "hidden", padding: 36, background: "var(--bg)" }}>
          <div style={{ borderRadius: 14, border: "1px solid var(--hairline)", background: "var(--surface)", padding: 32, height: "100%", boxShadow: "0 1px 0 oklch(0.94 0.005 80)" }}>
            <div className="bj-row" style={{ gap: 8, marginBottom: 18 }}>
              <Pill tone="ghost">Simulated</Pill>
              <Pill tone="ink">Saturday Physics</Pill>
              <Pill tone="sage">Just processed</Pill>
            </div>
            <h2 className="bj-serif" style={{ fontSize: 26, fontWeight: 400, marginBottom: 22 }}>
              Mechanics — Forces &amp; Motion
            </h2>
            <div style={{ fontSize: 11, letterSpacing: 0.14, textTransform: "uppercase", color: "var(--ink-3)", fontWeight: 500, marginBottom: 12 }}>
              What Bujhchi noticed
            </div>
            <Diagnosis style={{ fontSize: 26, maxWidth: 640, lineHeight: 1.25 }}>
              Most of the batch handled the calculation method, but{" "}
              <span style={{ background: "linear-gradient(transparent 60%, var(--clay-soft) 60%)" }}>
                14 students lost marks on final-answer details
              </span>{" "}
              — especially missing units.
            </Diagnosis>

            <div className="bj-row" style={{ gap: 36, marginTop: 28, paddingTop: 22, borderTop: "1px solid var(--hairline)" }}>
              <Ring value={26} max={40} size={72} thickness={5}
                label={<span style={{ fontSize: 18 }}>65%</span>} sub="Average" />
              <div className="bj-col" style={{ gap: 12, flex: 1 }}>
                <div style={{ fontSize: 11, letterSpacing: 0.14, textTransform: "uppercase", color: "var(--ink-3)", fontWeight: 500 }}>Top weak points</div>
                {WEAK_POINTS.slice(0, 3).map((w, i) => (
                  <div key={i} className="bj-row" style={{ gap: 12 }}>
                    <span className="bj-serif" style={{ fontSize: 14, flex: 1 }}>
                      {w.topic} <span style={{ color: "var(--ink-3)" }}>— {w.subtopic}</span>
                    </span>
                    <FrequencyBar count={w.count} total={31} tone="clay" width={90} />
                    <span className="bj-serif bj-num" style={{ fontSize: 14, minWidth: 24, textAlign: "right" }}>{w.count}</span>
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

// ─── Plan activation / payment ────────────────────────────────────────
function WebPlanActivation() {
  return (
    <div className="bj" style={{ width: 1320, height: 820, display: "flex", flexDirection: "column" }}>
      <div className="bj-row bj-hair-b" style={{ height: 56, padding: "0 28px", background: "var(--surface)", justifyContent: "space-between" }}>
        <Logo size={17} />
        <div className="bj-row" style={{ gap: 14, fontSize: 12, color: "var(--ink-3)" }}>
          <span>Step 5 of 5 · Activate your workspace</span>
        </div>
      </div>

      <main style={{ flex: 1, display: "grid", gridTemplateColumns: "1fr 1fr", overflow: "hidden" }}>
        {/* LEFT — pitch */}
        <div style={{ padding: "56px 60px", background: "var(--bg-2)", borderRight: "1px solid var(--hairline)", display: "flex", flexDirection: "column", justifyContent: "center" }}>
          <div style={{ fontSize: 11, letterSpacing: 0.14, textTransform: "uppercase", color: "var(--ink-3)", fontWeight: 500, marginBottom: 16 }}>
            One plan · monthly
          </div>
          <h1 className="bj-serif" style={{ fontSize: 38, fontWeight: 400, lineHeight: 1.15, letterSpacing: -0.015, marginBottom: 16, maxWidth: 480 }}>
            Activate Bujhchi for your batches.
          </h1>
          <div className="bj-serif" style={{ fontSize: 16, color: "var(--ink-2)", lineHeight: 1.55, maxWidth: 460, textWrap: "pretty", marginBottom: 32 }}>
            Bujhchi keeps a living picture of every student's weak points
            across all your batches. The simulated walkthrough was a sample.
            From here, real assignments. Real students. Real tracking.
          </div>

          <div className="bj-col" style={{ gap: 14, marginTop: 16 }}>
            {[
              ["Active workspace", "Batches, assignments, tracking, full history"],
              ["500 checks included", "One real assignment for a mid-sized batch"],
              ["Top up when you scale", "From Tk 1.60 per check, 90-day expiry"],
              ["Nothing deleted if you pause", "Your data stays, access pauses"],
            ].map(([t, s], i) => (
              <div key={i} className="bj-row" style={{ gap: 14 }}>
                <span style={{ width: 18, height: 18, borderRadius: 999, border: "1px solid var(--ink)", display: "grid", placeItems: "center", color: "var(--ink)", fontSize: 10 }}>✓</span>
                <div className="bj-col" style={{ gap: 2 }}>
                  <span style={{ fontSize: 14, color: "var(--ink)", fontWeight: 500 }}>{t}</span>
                  <span style={{ fontSize: 12, color: "var(--ink-3)" }}>{s}</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* RIGHT — purchase card */}
        <div style={{ padding: "56px 60px", display: "flex", alignItems: "center" }}>
          <div className="bj-card" style={{ padding: 32, width: "100%", maxWidth: 480 }}>
            <div className="bj-row" style={{ justifyContent: "space-between", marginBottom: 22 }}>
              <div className="bj-col" style={{ gap: 4 }}>
                <span style={{ fontSize: 11, letterSpacing: 0.12, textTransform: "uppercase", color: "var(--ink-3)", fontWeight: 500 }}>Bujhchi · Teacher</span>
                <span className="bj-serif" style={{ fontSize: 22, fontWeight: 500 }}>30-day plan</span>
              </div>
              <div className="bj-col" style={{ alignItems: "flex-end", gap: 2 }}>
                <span className="bj-serif bj-num" style={{ fontSize: 32, color: "var(--ink)", lineHeight: 1 }}>৳ 2,000</span>
                <span style={{ fontSize: 11, color: "var(--ink-3)" }}>per 30-day period</span>
              </div>
            </div>

            <div className="bj-col" style={{ gap: 10, paddingTop: 18, borderTop: "1px solid var(--hairline)" }}>
              <div className="bj-row" style={{ justifyContent: "space-between", fontSize: 13 }}>
                <span style={{ color: "var(--ink-2)" }}>Plan period</span>
                <span style={{ color: "var(--ink)" }}>21 May → 20 Jun, 2026</span>
              </div>
              <div className="bj-row" style={{ justifyContent: "space-between", fontSize: 13 }}>
                <span style={{ color: "var(--ink-2)" }}>Included answer checks</span>
                <span className="bj-num" style={{ color: "var(--ink)" }}>500</span>
              </div>
              <div className="bj-row" style={{ justifyContent: "space-between", fontSize: 13 }}>
                <span style={{ color: "var(--ink-2)" }}>Top-up credits</span>
                <span style={{ color: "var(--ink-3)" }}>Add later as needed</span>
              </div>
            </div>

            {/* Payment method */}
            <div style={{ marginTop: 24, paddingTop: 18, borderTop: "1px solid var(--hairline)" }}>
              <div style={{ fontSize: 11, letterSpacing: 0.12, textTransform: "uppercase", color: "var(--ink-3)", fontWeight: 500, marginBottom: 10 }}>
                Pay with
              </div>
              <div className="bj-row" style={{ gap: 8 }}>
                {[
                  { l: "bKash", on: true },
                  { l: "Card", on: false },
                  { l: "Nagad", on: false },
                  { l: "Rocket", on: false },
                ].map((p, i) => (
                  <div key={i} className="bj-row" style={{
                    flex: 1, padding: "10px 12px", justifyContent: "center",
                    border: p.on ? "1.5px solid var(--ink)" : "1px solid var(--hairline)",
                    borderRadius: 8, fontSize: 12,
                    background: p.on ? "var(--bg-2)" : "var(--surface)",
                    color: p.on ? "var(--ink)" : "var(--ink-2)",
                    fontWeight: p.on ? 500 : 400,
                  }}>{p.l}</div>
                ))}
              </div>
            </div>

            <Btn kind="primary" size="md" style={{ width: "100%", justifyContent: "center", marginTop: 24, padding: "12px 16px", fontSize: 14 }}>
              Activate workspace · ৳ 2,000
            </Btn>
            <div style={{ marginTop: 12, fontSize: 11, color: "var(--ink-3)", textAlign: "center" }}>
              Refund within 3 days if no assignment has been published.
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

// ─── Batch detail · student management ────────────────────────────────
function WebBatchDetail() {
  const students = [
    { name: "Ayesha Rahman",   avg: "88%",  trend: "up",     last: "37/40", weak: "—",                  state: "active" },
    { name: "Tahsin Karim",    avg: "76%",  trend: "up",     last: "30/40", weak: "Sig figs",           state: "active" },
    { name: "Nadia Hossain",   avg: "54%",  trend: "up",     last: "31/40", weak: "Free-body diagrams", state: "active" },
    { name: "Rafiq Ahmed",     avg: "68%",  trend: "flat",   last: "27/40", weak: "Units",              state: "active" },
    { name: "Maya Begum",      avg: "62%",  trend: "down",   last: "24/40", weak: "Units · Direction",  state: "active" },
    { name: "Reza Mahmud",     avg: "61%",  trend: "flat",   last: "23/40", weak: "Vector direction",   state: "active" },
    { name: "Lubna Akhtar",    avg: "42%",  trend: "down",   last: "16/40", weak: "Reaction pairs",     state: "active" },
    { name: "Zayd Chowdhury",  avg: "32%",  trend: "down",   last: "11/40", weak: "Newton's laws",      state: "attention" },
    { name: "Faiza Akter",     avg: "26%",  trend: "down",   last: "5/40",  weak: "Many blanks",        state: "attention" },
    { name: "Sara Iqbal",      avg: "—",    trend: null,     last: "UR",    weak: "Input quality",      state: "input" },
    { name: "Imran Khan",      avg: "—",    trend: null,     last: "—",     weak: "Did not submit ×4",  state: "missed" },
    { name: "Fariha Akhtar",   avg: "—",    trend: null,     last: "—",     weak: "Did not submit ×3",  state: "missed" },
  ];
  const pending = [
    { name: "Sajid Hossain",   when: "2 hrs ago" },
    { name: "Tania Pervin",    when: "yesterday" },
    { name: "Mehedi Rahman",   when: "yesterday" },
  ];

  return (
    <div className="bj" style={{ width: 1320, height: 900, display: "flex", flexDirection: "column" }}>
      <WebTopBar />
      <main style={{ flex: 1, padding: "26px 56px 40px", overflow: "hidden" }}>
        <div className="bj-row" style={{ justifyContent: "space-between", marginBottom: 22 }}>
          <Crumbs items={["AS Physics · Sat 4 PM"]} />
          <div className="bj-row" style={{ gap: 22, fontSize: 13 }}>
            <span style={{ color: "var(--ink-3)" }}>Overview</span>
            <span style={{ color: "var(--ink-3)" }}>Batch progress</span>
            <span style={{ color: "var(--ink)", borderBottom: "1.5px solid var(--ink)", paddingBottom: 6, fontWeight: 500 }}>Students</span>
            <span style={{ color: "var(--ink-3)" }}>Assignments</span>
            <span style={{ color: "var(--ink-3)" }}>Settings</span>
          </div>
        </div>

        {/* Header */}
        <div className="bj-row" style={{ justifyContent: "space-between", marginBottom: 22, alignItems: "flex-end" }}>
          <div className="bj-col" style={{ gap: 6 }}>
            <h1 className="bj-serif" style={{ fontSize: 28, fontWeight: 400 }}>Students</h1>
            <div style={{ fontSize: 13, color: "var(--ink-2)" }}>
              <span className="bj-num" style={{ color: "var(--ink)" }}>38</span> active ·{" "}
              <span className="bj-num" style={{ color: "var(--ink-2)" }}>3</span> pending requests
            </div>
          </div>
          <div className="bj-row" style={{ gap: 8 }}>
            <Btn kind="ghost" size="sm">Sort: needs attention</Btn>
            <Btn kind="ghost" size="sm">Export roster</Btn>
            <Btn kind="primary" size="sm">Share join link</Btn>
          </div>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 320px", gap: 32 }}>
          {/* Roster */}
          <section className="bj-card" style={{ padding: 0, overflow: "hidden" }}>
            <div className="bj-row bj-hair-b" style={{ padding: "12px 18px", background: "var(--bg-2)", fontSize: 11, letterSpacing: 0.08, textTransform: "uppercase", color: "var(--ink-3)", fontWeight: 500 }}>
              <div style={{ flex: 1.6 }}>Student</div>
              <div style={{ flex: 0.7 }}>Batch avg</div>
              <div style={{ flex: 0.7 }}>Latest</div>
              <div style={{ flex: 1.4 }}>Top weak area</div>
              <div style={{ width: 110, textAlign: "right" }}>Status</div>
            </div>
            {students.map((s, i) => {
              const stateMap = {
                active:    null,
                attention: { tone: "clay",  label: "Needs attention" },
                missed:    { tone: "clay",  label: "Missing work" },
                input:     { tone: "straw", label: "Input issue" },
              };
              const tone = s.state === "attention" || s.state === "missed" ? "clay"
                         : s.state === "input" ? "straw" : "ink";
              const trendIcon = s.trend === "up"   ? <span style={{ color: "var(--sage)", fontSize: 12 }}>↗</span>
                              : s.trend === "down" ? <span style={{ color: "var(--clay)", fontSize: 12 }}>↘</span>
                              : s.trend === "flat" ? <span style={{ color: "var(--ink-3)", fontSize: 12 }}>→</span>
                              : <span style={{ color: "var(--ink-4)", fontSize: 12 }}>—</span>;
              const badge = stateMap[s.state];
              return (
                <div key={i} className="bj-row" style={{
                  padding: "12px 18px",
                  borderBottom: i < students.length - 1 ? "1px solid var(--hairline)" : "none",
                  background: s.state === "missed" ? "oklch(0.985 0.012 28)" : "transparent",
                }}>
                  <div className="bj-row" style={{ flex: 1.6, gap: 10 }}>
                    <Initials name={s.name} size={28} tone={tone} />
                    <span style={{ fontSize: 13, color: "var(--ink)" }}>{s.name}</span>
                  </div>
                  <div className="bj-row" style={{ flex: 0.7, gap: 6 }}>
                    <span className="bj-serif bj-num" style={{ fontSize: 13, color: s.avg === "—" ? "var(--ink-4)" : "var(--ink)" }}>{s.avg}</span>
                    {trendIcon}
                  </div>
                  <div style={{ flex: 0.7, fontSize: 13, color: s.last === "—" || s.last === "UR" ? "var(--ink-3)" : "var(--ink)", fontFamily: "var(--serif)", fontVariantNumeric: "tabular-nums" }}>{s.last}</div>
                  <div style={{ flex: 1.4, fontSize: 12, color: "var(--ink-2)" }}>{s.weak}</div>
                  <div style={{ width: 110, textAlign: "right" }}>
                    {badge ? <Pill tone={badge.tone}>{badge.label}</Pill> : <span style={{ fontSize: 11, color: "var(--ink-3)" }}>—</span>}
                  </div>
                </div>
              );
            })}
          </section>

          {/* Pending + join link */}
          <aside className="bj-col" style={{ gap: 22 }}>
            <div className="bj-card" style={{ padding: 18 }}>
              <SectionHead kicker="Join requests" title="3 pending" hint="Auto-expire after 7 days" />
              {pending.map((p, i) => (
                <div key={i} className="bj-row" style={{ padding: "10px 0", gap: 10, borderBottom: i < pending.length - 1 ? "1px solid var(--hairline)" : "none" }}>
                  <Initials name={p.name} size={28} />
                  <div className="bj-col" style={{ flex: 1, gap: 2 }}>
                    <span style={{ fontSize: 13 }}>{p.name}</span>
                    <span style={{ fontSize: 11, color: "var(--ink-3)" }}>Requested {p.when}</span>
                  </div>
                  <Btn kind="primary" size="sm" style={{ padding: "4px 10px", fontSize: 11 }}>Accept</Btn>
                </div>
              ))}
            </div>

            <div className="bj-card" style={{ padding: 18 }}>
              <SectionHead kicker="Join link" title="Share with students" />
              <div className="bj-row" style={{ padding: "10px 12px", background: "var(--bg-2)", border: "1px solid var(--hairline)", borderRadius: 8, justifyContent: "space-between", marginBottom: 8 }}>
                <span className="bj-mono" style={{ fontSize: 11, color: "var(--ink)" }}>bujhchi.app/join/PHY-SAT-3T9</span>
                <span style={{ fontSize: 11, color: "var(--accent)" }}>Copy</span>
              </div>
              <div className="bj-row" style={{ gap: 8 }}>
                <Btn kind="ghost" size="sm" style={{ flex: 1, justifyContent: "center" }}>QR code</Btn>
                <Btn kind="ghost" size="sm" style={{ flex: 1, justifyContent: "center" }}>WhatsApp</Btn>
              </div>
            </div>

            <div className="bj-card" style={{ padding: 18 }}>
              <SectionHead kicker="Batch health" title="At a glance" />
              <div className="bj-col" style={{ gap: 12, marginTop: 4 }}>
                {[
                  { l: "Batch average", v: "62%", tone: "ink" },
                  { l: "Submission rate", v: "85%", tone: "ink" },
                  { l: "Repeated weak areas", v: "4", tone: "clay" },
                  { l: "Students needing attention", v: "5", tone: "clay" },
                ].map((r, i) => (
                  <div key={i} className="bj-row" style={{ justifyContent: "space-between" }}>
                    <span style={{ fontSize: 12, color: "var(--ink-2)" }}>{r.l}</span>
                    <span className="bj-serif bj-num" style={{ fontSize: 14, color: r.tone === "clay" ? "var(--clay)" : "var(--ink)" }}>{r.v}</span>
                  </div>
                ))}
              </div>
            </div>
          </aside>
        </div>
      </main>
    </div>
  );
}

// ─── Top-up modal (over the diagnosis screen) ────────────────────────
function WebTopUp() {
  const [selected, setSelected] = React.useState(1);
  const packs = [
    { credits: 500,   price: 1000, per: 2.00 },
    { credits: 1500,  price: 2700, per: 1.80, popular: true },
    { credits: 3000,  price: 5100, per: 1.70 },
    { credits: 5000,  price: 8000, per: 1.60 },
  ];
  return (
    <div className="bj" style={{ width: 1320, height: 820, position: "relative", overflow: "hidden" }}>
      {/* Backdrop: dim diagnosis */}
      <div style={{ position: "absolute", inset: 0, filter: "blur(2px)", opacity: 0.4, pointerEvents: "none" }}>
        <WebTopBar />
        <div style={{ padding: 40 }}>
          <div className="bj-card" style={{ padding: 22, height: 600 }}>
            <h1 className="bj-serif" style={{ fontSize: 28 }}>Mechanics — Forces &amp; Motion</h1>
          </div>
        </div>
      </div>
      <div style={{ position: "absolute", inset: 0, background: "oklch(0.22 0.008 80 / 0.32)" }} />

      {/* Modal */}
      <div style={{
        position: "absolute", top: "50%", left: "50%", transform: "translate(-50%, -50%)",
        width: 720, background: "var(--surface)", borderRadius: 16,
        border: "1px solid var(--hairline-strong)",
        boxShadow: "0 24px 60px oklch(0.22 0.008 80 / 0.15)",
        overflow: "hidden",
      }}>
        <div className="bj-row bj-hair-b" style={{ padding: "20px 28px", justifyContent: "space-between" }}>
          <div className="bj-col" style={{ gap: 4 }}>
            <div style={{ fontSize: 11, letterSpacing: 0.14, textTransform: "uppercase", color: "var(--ink-3)", fontWeight: 500 }}>Top up</div>
            <h2 className="bj-serif" style={{ fontSize: 22, fontWeight: 400 }}>Add answer checks</h2>
          </div>
          <span style={{ fontSize: 18, color: "var(--ink-3)" }}>×</span>
        </div>

        <div style={{ padding: 28 }}>
          {/* Why */}
          <div className="bj-row" style={{ padding: 16, background: "oklch(0.97 0.025 75)", border: "1px solid oklch(0.86 0.06 75)", borderRadius: 10, gap: 12, marginBottom: 22 }}>
            <div style={{ width: 8, height: 8, borderRadius: 999, background: "var(--straw)", marginTop: 6 }} />
            <div className="bj-col" style={{ flex: 1, gap: 2 }}>
              <span style={{ fontSize: 13, color: "var(--ink)", fontWeight: 500 }}>
                A2 Physics · Capacitance needs 42 more checks to process.
              </span>
              <span style={{ fontSize: 12, color: "var(--ink-3)" }}>
                Your balance after the next assignment will likely run out.
                Bujhchi recommends 1,500 checks.
              </span>
            </div>
          </div>

          {/* Packs */}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            {packs.map((p, i) => (
              <button key={i} onClick={() => setSelected(i)} style={{
                padding: 18, textAlign: "left",
                background: selected === i ? "var(--bg-2)" : "var(--surface)",
                border: selected === i ? "1.5px solid var(--ink)" : "1px solid var(--hairline)",
                borderRadius: 10, cursor: "pointer", position: "relative",
              }}>
                {p.popular && <div style={{ position: "absolute", top: -1, right: 14, padding: "3px 8px", background: "var(--ink)", color: "var(--bg)", borderRadius: "0 0 4px 4px", fontSize: 10, letterSpacing: 0.08, textTransform: "uppercase", fontWeight: 500 }}>Recommended</div>}
                <div className="bj-row" style={{ justifyContent: "space-between", alignItems: "baseline" }}>
                  <span className="bj-serif bj-num" style={{ fontSize: 26, fontWeight: 500 }}>{p.credits.toLocaleString()}</span>
                  <span className="bj-serif bj-num" style={{ fontSize: 16, color: "var(--ink-2)" }}>৳ {p.price.toLocaleString()}</span>
                </div>
                <div className="bj-row" style={{ justifyContent: "space-between", marginTop: 4 }}>
                  <span style={{ fontSize: 11, color: "var(--ink-3)" }}>checks</span>
                  <span className="bj-mono" style={{ fontSize: 11, color: "var(--ink-3)" }}>৳ {p.per.toFixed(2)} / check</span>
                </div>
              </button>
            ))}
          </div>

          {/* Summary */}
          <div style={{ marginTop: 22, padding: "16px 18px", border: "1px solid var(--hairline)", borderRadius: 10 }}>
            <div className="bj-row" style={{ justifyContent: "space-between", marginBottom: 6 }}>
              <span style={{ fontSize: 12, color: "var(--ink-3)" }}>Current balance</span>
              <span className="bj-serif bj-num" style={{ fontSize: 13 }}>312 checks</span>
            </div>
            <div className="bj-row" style={{ justifyContent: "space-between", marginBottom: 6 }}>
              <span style={{ fontSize: 12, color: "var(--ink-3)" }}>After top-up</span>
              <span className="bj-serif bj-num" style={{ fontSize: 13, color: "var(--ink)" }}>1,812 checks</span>
            </div>
            <div className="bj-row" style={{ justifyContent: "space-between" }}>
              <span style={{ fontSize: 12, color: "var(--ink-3)" }}>Top-up expiry</span>
              <span className="bj-mono" style={{ fontSize: 12, color: "var(--ink-2)" }}>19 Aug, 2026 · 90 days</span>
            </div>
          </div>

          <div className="bj-row" style={{ gap: 12, marginTop: 22 }}>
            <Btn kind="ghost" size="md" style={{ flex: 1, justifyContent: "center" }}>Cancel</Btn>
            <Btn kind="primary" size="md" style={{ flex: 2, justifyContent: "center", padding: "12px 16px" }}>
              Pay ৳ 2,700 and add 1,500 checks
            </Btn>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Plan expired — workspace locked ──────────────────────────────────
function WebPlanExpired() {
  return (
    <div className="bj" style={{ width: 1320, height: 820, display: "flex", flexDirection: "column" }}>
      <WebTopBar plain />
      <main style={{ flex: 1, display: "grid", gridTemplateColumns: "1fr 1fr", overflow: "hidden" }}>
        <div style={{ padding: "72px 60px", background: "var(--bg-2)", borderRight: "1px solid var(--hairline)", display: "flex", flexDirection: "column", justifyContent: "center" }}>
          <Pill tone="clay" style={{ alignSelf: "flex-start", marginBottom: 16 }}>Plan ended · 20 May</Pill>
          <h1 className="bj-serif" style={{ fontSize: 38, fontWeight: 400, lineHeight: 1.15, letterSpacing: -0.015, marginBottom: 14, maxWidth: 460 }}>
            Your workspace is paused.
          </h1>
          <div className="bj-serif" style={{ fontSize: 16, color: "var(--ink-2)", lineHeight: 1.55, maxWidth: 460, textWrap: "pretty", marginBottom: 28 }}>
            Nothing has been deleted. Your 4 batches, 28 assignments, and the
            tracking history they generated are all preserved. Renew to open
            them again.
          </div>

          <div className="bj-card" style={{ padding: 20, maxWidth: 460 }}>
            <div style={{ fontSize: 11, letterSpacing: 0.12, textTransform: "uppercase", color: "var(--ink-3)", fontWeight: 500, marginBottom: 10 }}>While paused</div>
            <div className="bj-col" style={{ gap: 8, fontSize: 13, color: "var(--ink-2)" }}>
              <div className="bj-row" style={{ gap: 10 }}><span className="bj-dot ink" style={{ background: "var(--ink-3)" }} />Students see a truthful "awaiting teacher processing" state</div>
              <div className="bj-row" style={{ gap: 10 }}><span className="bj-dot ink" style={{ background: "var(--ink-3)" }} />1 batch is held with 84 submissions waiting</div>
              <div className="bj-row" style={{ gap: 10 }}><span className="bj-dot ink" style={{ background: "var(--ink-3)" }} />Top-up credits keep counting toward their 90-day expiry</div>
            </div>
          </div>
        </div>

        <div style={{ padding: "72px 60px", display: "flex", alignItems: "center" }}>
          <div className="bj-card" style={{ padding: 32, width: "100%", maxWidth: 480 }}>
            <div className="bj-row" style={{ justifyContent: "space-between", marginBottom: 22 }}>
              <span className="bj-serif" style={{ fontSize: 20, fontWeight: 500 }}>Renew · 30 days</span>
              <span className="bj-serif bj-num" style={{ fontSize: 26 }}>৳ 2,000</span>
            </div>

            <div className="bj-col" style={{ gap: 8, fontSize: 13, padding: "16px 0", borderTop: "1px solid var(--hairline)", borderBottom: "1px solid var(--hairline)" }}>
              <div className="bj-row" style={{ justifyContent: "space-between" }}>
                <span style={{ color: "var(--ink-2)" }}>New plan period</span>
                <span>21 May → 20 Jun</span>
              </div>
              <div className="bj-row" style={{ justifyContent: "space-between" }}>
                <span style={{ color: "var(--ink-2)" }}>Included checks</span>
                <span className="bj-num">500</span>
              </div>
              <div className="bj-row" style={{ justifyContent: "space-between" }}>
                <span style={{ color: "var(--ink-2)" }}>Existing top-ups (carry over)</span>
                <span className="bj-num">+ 1,200</span>
              </div>
            </div>

            <Btn kind="primary" size="md" style={{ width: "100%", justifyContent: "center", marginTop: 22, padding: "12px 16px" }}>
              Renew and unlock workspace
            </Btn>
            <div style={{ marginTop: 12, fontSize: 11, color: "var(--ink-3)", textAlign: "center" }}>
              Held batch will wait for your <span style={{ color: "var(--ink-2)" }}>Process now</span> tap after renewal.
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

Object.assign(window, { WebOnboarding, WebPlanActivation, WebBatchDetail, WebTopUp, WebPlanExpired });
