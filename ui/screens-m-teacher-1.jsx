// Bujhchi — Mobile · Teacher (part 1)
// Auth, onboarding, plan activation, home, batch list/detail.
// iOS device on hero screens; Android for one or two to show Material cadence.

// ─── Sign in ─────────────────────────────────────────────────────────
function MTeacherSignIn() {
  return (
    <IOSDevice title={null}>
      <div className="mob" style={{ minHeight: "100%", padding: "0 24px", display: "flex", flexDirection: "column" }}>
        <div style={{ height: 80 }} />
        <MLogo size={20} />
        <div style={{ height: 56 }} />

        <h1 className="mob-serif" style={{ fontSize: 32, fontWeight: 500, lineHeight: 1.1, marginBottom: 10, textWrap: "pretty" }}>
          Welcome back.
        </h1>
        <div className="mob-serif" style={{ fontSize: 15, color: "var(--m-ink-2)", lineHeight: 1.5, marginBottom: 36 }}>
          Sign in to your teacher workspace.
        </div>

        <div className="mob-col" style={{ gap: 14 }}>
          <div className="mob-col" style={{ gap: 6 }}>
            <span style={{ fontSize: 11, color: "var(--m-ink-3)", letterSpacing: 0.08, textTransform: "uppercase", fontWeight: 600 }}>Email</span>
            <div style={{ padding: "13px 16px", background: "var(--m-surface)", border: "1px solid var(--m-hairline)", borderRadius: 12, fontSize: 15 }}>
              tahmid@bujhchi.app
            </div>
          </div>
          <div className="mob-col" style={{ gap: 6 }}>
            <div className="mob-row" style={{ justifyContent: "space-between" }}>
              <span style={{ fontSize: 11, color: "var(--m-ink-3)", letterSpacing: 0.08, textTransform: "uppercase", fontWeight: 600 }}>Password</span>
              <span style={{ fontSize: 12, color: "var(--m-accent)" }}>Forgot?</span>
            </div>
            <div style={{ padding: "13px 16px", background: "var(--m-surface)", border: "1.5px solid var(--m-ink)", borderRadius: 12, fontFamily: "var(--m-mono)", letterSpacing: 4, fontSize: 15 }}>
              ••••••••
            </div>
          </div>
        </div>

        <div style={{ marginTop: 28 }}>
          <MBtn full kind="ink">Sign in</MBtn>
        </div>

        <div className="mob-row" style={{ justifyContent: "center", gap: 16, marginTop: 32 }}>
          <div style={{ flex: 1, height: 1, background: "var(--m-hairline)" }} />
          <span style={{ fontSize: 11, color: "var(--m-ink-3)", letterSpacing: 0.08, textTransform: "uppercase", fontWeight: 600 }}>Or</span>
          <div style={{ flex: 1, height: 1, background: "var(--m-hairline)" }} />
        </div>

        <div className="mob-col" style={{ gap: 12, marginTop: 28 }}>
          <MBtn full kind="ghost">Continue with Google</MBtn>
          <MBtn full kind="ghost">Continue with Apple</MBtn>
        </div>

        <div style={{ flex: 1 }} />
        <div style={{ textAlign: "center", fontSize: 13, color: "var(--m-ink-2)", paddingBottom: 16 }}>
          New teacher? <span style={{ color: "var(--m-accent)", fontWeight: 500 }}>Create account</span>
        </div>
      </div>
    </IOSDevice>
  );
}

// ─── Onboarding — Step 1: intro ─────────────────────────────────────
function MTeacherOnboard1() {
  return (
    <IOSDevice title={null}>
      <div className="mob" style={{ minHeight: "100%", display: "flex", flexDirection: "column" }}>
        {/* progress dots */}
        <div className="mob-row" style={{ padding: "12px 24px", gap: 6, justifyContent: "center" }}>
          {[true, false, false, false, false].map((on, i) => (
            <div key={i} style={{
              flex: 1, height: 3, borderRadius: 999,
              background: on ? "var(--m-ink)" : "var(--m-hairline)",
            }} />
          ))}
        </div>

        <div style={{ padding: "16px 24px 0", flex: 1, display: "flex", flexDirection: "column" }}>
          <MChip tone="ghost" style={{ alignSelf: "flex-start" }}>Walkthrough · Step 1 of 5</MChip>
          <h1 className="mob-serif" style={{ fontSize: 28, fontWeight: 500, lineHeight: 1.15, marginTop: 20, marginBottom: 14, textWrap: "pretty" }}>
            Watch one batch run end-to-end before you pay.
          </h1>
          <div className="mob-serif" style={{ fontSize: 15, color: "var(--m-ink-2)", lineHeight: 1.55, marginBottom: 28, textWrap: "pretty" }}>
            We'll simulate a Physics batch — students, an assignment, photo submissions, AI grading, and the diagnosis screen that makes Bujhchi worth paying for.
          </div>

          {/* Mocked screenshot card */}
          <div style={{
            padding: 20, borderRadius: 16,
            background: "var(--m-surface)", border: "1px solid var(--m-hairline)",
            flex: 1, maxHeight: 360,
          }}>
            <div className="mob-row" style={{ gap: 6, marginBottom: 10 }}>
              <MChip tone="ghost">Simulated</MChip>
              <MChip tone="sage">Just processed</MChip>
            </div>
            <div style={{ fontSize: 10, letterSpacing: 0.12, textTransform: "uppercase", color: "var(--m-ink-3)", fontWeight: 600, marginBottom: 8 }}>What Bujhchi noticed</div>
            <div className="mob-serif" style={{ fontSize: 18, lineHeight: 1.3, textWrap: "pretty", color: "var(--m-ink)" }}>
              14 students lost marks on final-answer details, even where the method was right.
            </div>
            <div className="mob-row" style={{ marginTop: 22, gap: 12, alignItems: "center" }}>
              <MRing value={26} max={40} size={60} thickness={4}
                label={<span style={{ fontSize: 14 }}>65%</span>} />
              <div className="mob-col" style={{ flex: 1, gap: 4, fontSize: 11 }}>
                <span style={{ color: "var(--m-ink-3)" }}>Average · 31 of 38 submitted</span>
                <MFreq count={14} total={31} tone="clay" width="100%" />
              </div>
            </div>
          </div>
        </div>

        <div style={{ padding: "20px 24px 24px" }}>
          <MBtn full kind="ink">Start the walkthrough →</MBtn>
          <div style={{ textAlign: "center", marginTop: 14, fontSize: 13, color: "var(--m-ink-3)" }}>
            Skip · I know what Bujhchi does
          </div>
        </div>
      </div>
    </IOSDevice>
  );
}

// ─── Onboarding — Step final: ready to activate ─────────────────────
function MTeacherOnboard2() {
  return (
    <IOSDevice title={null}>
      <div className="mob" style={{ minHeight: "100%", display: "flex", flexDirection: "column" }}>
        <div className="mob-row" style={{ padding: "12px 24px", gap: 6 }}>
          {[true, true, true, true, true].map((on, i) => (
            <div key={i} style={{
              flex: 1, height: 3, borderRadius: 999,
              background: on ? "var(--m-ink)" : "var(--m-hairline)",
            }} />
          ))}
        </div>

        <div style={{ padding: "20px 24px 0", flex: 1 }}>
          <MChip tone="sage" style={{ alignSelf: "flex-start" }}>Walkthrough complete</MChip>
          <h1 className="mob-serif" style={{ fontSize: 30, fontWeight: 500, lineHeight: 1.1, marginTop: 18, marginBottom: 14, textWrap: "pretty" }}>
            Now make it real.
          </h1>
          <div className="mob-serif" style={{ fontSize: 15, color: "var(--m-ink-2)", lineHeight: 1.55, marginBottom: 28, textWrap: "pretty" }}>
            One 30-day plan opens your workspace. 500 answer checks included.
          </div>

          <div className="mob-card" style={{ padding: 20, marginBottom: 14 }}>
            <div className="mob-row" style={{ justifyContent: "space-between", marginBottom: 4 }}>
              <span className="mob-serif" style={{ fontSize: 18, fontWeight: 500 }}>30-day plan</span>
              <span className="mob-serif mob-num" style={{ fontSize: 22, fontWeight: 500 }}>৳ 2,000</span>
            </div>
            <div style={{ fontSize: 12, color: "var(--m-ink-3)", marginBottom: 16 }}>21 May → 20 Jun, 2026</div>

            <div className="mob-col" style={{ gap: 10 }}>
              {[
                "Batches, assignments, tracking dashboards",
                "500 answer checks included (one full assignment)",
                "Top up from ৳ 1.60 per check, expires 90 days",
                "Refund within 3 days if you haven't published",
              ].map((t, i) => (
                <div key={i} className="mob-row" style={{ gap: 10 }}>
                  <span style={{ width: 16, height: 16, borderRadius: 999, border: "1.5px solid var(--m-ink)", display: "grid", placeItems: "center", flexShrink: 0, fontSize: 9, fontWeight: 700 }}>✓</span>
                  <span style={{ fontSize: 13, color: "var(--m-ink-2)", lineHeight: 1.4 }}>{t}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div style={{ padding: "16px 24px 24px" }}>
          <MBtn full kind="ink">Activate workspace · ৳ 2,000</MBtn>
        </div>
      </div>
    </IOSDevice>
  );
}

// ─── Plan activation · checkout (Android) ────────────────────────────
function MTeacherCheckout() {
  return (
    <AndroidDevice title="Activate plan" large={false}>
      <div className="mob" style={{ minHeight: "100%", padding: "8px 16px 24px" }}>
        <div className="mob-card" style={{ padding: 20, marginBottom: 16 }}>
          <div className="mob-row" style={{ justifyContent: "space-between", marginBottom: 12 }}>
            <div className="mob-col" style={{ gap: 4 }}>
              <span style={{ fontSize: 11, color: "var(--m-ink-3)", letterSpacing: 0.08, textTransform: "uppercase", fontWeight: 600 }}>Bujhchi · Teacher</span>
              <span className="mob-serif" style={{ fontSize: 22, fontWeight: 500 }}>30-day plan</span>
            </div>
            <span className="mob-serif mob-num" style={{ fontSize: 26, fontWeight: 500 }}>৳ 2,000</span>
          </div>
          <div className="mob-col" style={{ gap: 8, paddingTop: 12, borderTop: "1px solid var(--m-hairline)" }}>
            <div className="mob-row" style={{ justifyContent: "space-between", fontSize: 13 }}>
              <span style={{ color: "var(--m-ink-2)" }}>Plan period</span>
              <span>21 May → 20 Jun</span>
            </div>
            <div className="mob-row" style={{ justifyContent: "space-between", fontSize: 13 }}>
              <span style={{ color: "var(--m-ink-2)" }}>Included checks</span>
              <span className="mob-num">500</span>
            </div>
          </div>
        </div>

        <MGroupHeader>Pay with</MGroupHeader>
        <div className="mob-group">
          {[
            { l: "bKash", sub: "01XXX XX1234", on: true },
            { l: "Nagad", sub: "Add account",  on: false },
            { l: "Card",  sub: "Visa, Mastercard", on: false },
            { l: "Rocket", sub: "Add account", on: false },
          ].map((p, i) => (
            <div key={i} className="mob-row-item">
              <div style={{
                width: 22, height: 22, borderRadius: 999,
                border: "1.5px solid " + (p.on ? "var(--m-ink)" : "var(--m-hairline-strong)"),
                display: "grid", placeItems: "center",
              }}>
                {p.on && <div style={{ width: 12, height: 12, borderRadius: 999, background: "var(--m-ink)" }} />}
              </div>
              <div className="mob-col" style={{ flex: 1, gap: 2 }}>
                <span style={{ fontSize: 14, fontWeight: 500 }}>{p.l}</span>
                <span style={{ fontSize: 12, color: "var(--m-ink-3)" }}>{p.sub}</span>
              </div>
            </div>
          ))}
        </div>

        <div style={{ marginTop: 18 }}>
          <MBtn full kind="ink">Pay ৳ 2,000</MBtn>
        </div>

        <div style={{ marginTop: 14, fontSize: 11, color: "var(--m-ink-3)", textAlign: "center", lineHeight: 1.5 }}>
          You'll get a receipt. Refund within 3 days if no assignment is published.
        </div>
      </div>
    </AndroidDevice>
  );
}

// ─── Receipt — payment success ──────────────────────────────────────
function MTeacherReceipt() {
  return (
    <IOSDevice title={null}>
      <div className="mob" style={{ minHeight: "100%", background: "var(--m-bg-2)", display: "flex", flexDirection: "column" }}>
        <div className="mob-row" style={{ padding: "12px 18px", justifyContent: "space-between" }}>
          <span style={{ fontSize: 13, color: "var(--m-ink-3)" }}>Receipt</span>
          <span style={{ fontSize: 15, color: "var(--m-accent)" }}>Done</span>
        </div>

        <div style={{ padding: "12px 24px 0", flex: 1, display: "flex", flexDirection: "column", alignItems: "center" }}>
          <div style={{
            width: 60, height: 60, borderRadius: 999,
            background: "var(--m-sage-soft)", color: "var(--m-sage)",
            display: "grid", placeItems: "center",
            fontSize: 28, fontWeight: 600,
            marginTop: 24, marginBottom: 18,
          }}>✓</div>
          <h1 className="mob-serif" style={{ fontSize: 24, fontWeight: 500, textAlign: "center", lineHeight: 1.25, marginBottom: 8 }}>
            Workspace activated.
          </h1>
          <div className="mob-serif" style={{ fontSize: 14, color: "var(--m-ink-2)", textAlign: "center", maxWidth: 320, lineHeight: 1.5, marginBottom: 28 }}>
            Your 30-day plan is live. You have 500 answer checks ready.
          </div>

          {/* Receipt card — torn-edge feel */}
          <div style={{
            width: "100%", background: "var(--m-surface)",
            borderRadius: 16, padding: 22,
            border: "1px solid var(--m-hairline)",
            position: "relative", marginBottom: 24,
          }}>
            <div style={{
              position: "absolute", left: 0, right: 0, top: 76, height: 12,
              background: "repeating-linear-gradient(90deg, var(--m-surface) 0 6px, transparent 6px 12px)",
              borderTop: "1px dashed var(--m-hairline-strong)",
            }} />
            <div className="mob-row" style={{ justifyContent: "space-between", marginBottom: 12 }}>
              <div className="mob-col" style={{ gap: 2 }}>
                <span style={{ fontSize: 11, letterSpacing: 0.08, textTransform: "uppercase", color: "var(--m-ink-3)", fontWeight: 600 }}>Receipt</span>
                <span className="mob-mono" style={{ fontSize: 11, color: "var(--m-ink-2)" }}>RCP · BJ-2A91F</span>
              </div>
              <MLogo size={14} />
            </div>
            <div style={{ height: 32 }} />
            <div className="mob-col" style={{ gap: 10, fontSize: 13 }}>
              <div className="mob-row" style={{ justifyContent: "space-between" }}>
                <span style={{ color: "var(--m-ink-3)" }}>30-day teacher plan</span>
                <span className="mob-num">৳ 2,000</span>
              </div>
              <div className="mob-row" style={{ justifyContent: "space-between" }}>
                <span style={{ color: "var(--m-ink-3)" }}>Included checks</span>
                <span className="mob-num">500</span>
              </div>
              <div className="mob-row" style={{ justifyContent: "space-between" }}>
                <span style={{ color: "var(--m-ink-3)" }}>Paid via</span>
                <span>bKash · 01XXX XX1234</span>
              </div>
              <div className="mob-row" style={{ justifyContent: "space-between", paddingTop: 10, borderTop: "1px solid var(--m-hairline)", marginTop: 4 }}>
                <span style={{ fontWeight: 500 }}>Total</span>
                <span className="mob-serif mob-num" style={{ fontSize: 18, fontWeight: 500 }}>৳ 2,000</span>
              </div>
            </div>

            {/* QR for admin lookup */}
            <div className="mob-row" style={{ marginTop: 18, paddingTop: 18, borderTop: "1px dashed var(--m-hairline-strong)", gap: 12 }}>
              <div style={{ width: 56, height: 56, borderRadius: 4, background:
                "linear-gradient(45deg, var(--m-ink) 25%, transparent 25%) 0 0/8px 8px, var(--m-surface)" }} />
              <div className="mob-col" style={{ flex: 1, gap: 2 }}>
                <span style={{ fontSize: 11, color: "var(--m-ink-3)" }}>For support / refunds</span>
                <span className="mob-mono" style={{ fontSize: 10, color: "var(--m-ink-2)" }}>RCP-BJ-2A91F-08C</span>
              </div>
            </div>
          </div>
        </div>

        <div style={{ padding: "0 24px 24px" }}>
          <MBtn full kind="ink">Go to workspace →</MBtn>
        </div>
      </div>
    </IOSDevice>
  );
}

// ─── Home ───────────────────────────────────────────────────────────
function MTeacherHome() {
  return (
    <IOSDevice title={null}>
      <div className="mob mob-screen" style={{ paddingBottom: 32 }}>
        <MNav
          title="Good morning, Tahmid"
          sub="Tuesday, 19 May"
          leading={<MLogo size={17} />}
          trailing={
            <>
              <MIconBtn>🔔</MIconBtn>
              <MInitials name="Tahmid Hasan" size={30} />
            </>
          }
        />

        <div className="mob-col" style={{ padding: "0 16px", gap: 22 }}>
          {/* Held-batch banner */}
          <div className="mob-card" style={{ padding: 16, background: "oklch(0.97 0.025 75)", borderColor: "oklch(0.86 0.06 75)" }}>
            <div className="mob-row" style={{ gap: 10, marginBottom: 8 }}>
              <span className="mob-dot straw" style={{ marginTop: 6 }} />
              <span style={{ fontSize: 14, fontWeight: 500 }}>A2 Physics · Capacitance is held</span>
            </div>
            <div style={{ fontSize: 12, color: "var(--m-ink-3)", marginBottom: 14, lineHeight: 1.5 }}>
              Needs 42 more checks to release results to 21 students.
            </div>
            <div className="mob-row" style={{ gap: 8 }}>
              <MBtn kind="ink" size="sm">Top up</MBtn>
              <MBtn kind="ghost" size="sm">Read details</MBtn>
            </div>
          </div>

          <div>
            <MGroupHeader action="View all">To read</MGroupHeader>
            <div className="mob-col" style={{ gap: 12 }}>
              {[
                { batch: "AS Physics · Sat 4 PM", title: "Mechanics — Forces & Motion", insight: "14 students lost marks on units, even where the method was right.", marks: "26/40", pct: 65, tone: "clay", when: "2h ago" },
                { batch: "O-Level Physics", title: "Thermal Physics — Heat Transfer", insight: "Convection often missing the density argument.", marks: "18/30", pct: 60, tone: "straw", when: "Yesterday" },
                { batch: "Revision Group", title: "Past Paper 2023 ON · P2", insight: "Solid mechanics. Quantum questions left blank by half.", marks: "42/60", pct: 70, tone: "sage", when: "3d ago" },
              ].map((r, i) => (
                <div key={i} className="mob-card" style={{ padding: 16 }}>
                  <div className="mob-row" style={{ justifyContent: "space-between", marginBottom: 8 }}>
                    <span style={{ fontSize: 11, color: "var(--m-ink-3)", letterSpacing: 0.08, textTransform: "uppercase", fontWeight: 600 }}>{r.batch}</span>
                    <span style={{ fontSize: 11, color: "var(--m-ink-3)" }}>{r.when}</span>
                  </div>
                  <div className="mob-row" style={{ gap: 14, alignItems: "flex-start" }}>
                    <MMarkBadge value={r.marks.split("/")[0]} max={r.marks.split("/")[1]} tone={r.tone} size={52} />
                    <div className="mob-col" style={{ flex: 1, gap: 4 }}>
                      <span className="mob-serif" style={{ fontSize: 16, fontWeight: 500, lineHeight: 1.3 }}>{r.title}</span>
                      <span className="mob-serif" style={{ fontSize: 13, color: "var(--m-ink-2)", lineHeight: 1.45 }}>{r.insight}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div>
            <MGroupHeader>This week</MGroupHeader>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <MStatTile label="Checks used" value="188" sub="of 500 monthly" />
              <MStatTile label="Active batches" value="4" sub="103 students total" />
              <MStatTile label="Assignments out" value="2" sub="closing this week" />
              <MStatTile label="Plan renews" value="19d" sub="20 Jun" />
            </div>
          </div>
        </div>

        <div style={{ height: 16 }} />
        <MTabBar tabs={[
          { label: "Home", on: true, icon: "■" },
          { label: "Batches", icon: "B" },
          { label: "Library", icon: "L" },
          { label: "Settings", icon: "·" },
        ]} />
      </div>
    </IOSDevice>
  );
}

// ─── Batch list ─────────────────────────────────────────────────────
function MTeacherBatchList() {
  return (
    <IOSDevice title={null}>
      <div className="mob mob-screen" style={{ paddingBottom: 24 }}>
        <MNav
          title="Batches"
          sub="4 active · 103 students total"
          leading={<MBack label="Home" />}
          trailing={<MIconBtn>+</MIconBtn>}
        />

        <div className="mob-col" style={{ padding: "0 16px", gap: 12 }}>
          <MSeg options={["All", "Needs attention", "Held"]} value="All" />

          <div className="mob-col" style={{ gap: 12, marginTop: 8 }}>
            {[
              { n: "AS Physics", s: "Saturday 4 PM · 38 students", health: "62% avg", dot: "clay", flag: "Mechanics ready" },
              { n: "A2 Physics", s: "Sunday 6 PM · 24 students", health: "58% avg", dot: "straw", flag: "Held · top up" },
              { n: "O-Level Physics", s: "Friday 3 PM · 41 students", health: "67% avg", dot: null, flag: "All caught up" },
              { n: "Revision Group", s: "12 students · revision-only", health: "70% avg", dot: null, flag: "Past paper graded" },
            ].map((b, i) => (
              <div key={i} className="mob-card" style={{ padding: 16 }}>
                <div className="mob-row" style={{ justifyContent: "space-between", marginBottom: 8 }}>
                  <div className="mob-row" style={{ gap: 8 }}>
                    <h3 className="mob-serif" style={{ fontSize: 17, fontWeight: 500 }}>{b.n}</h3>
                    {b.dot && <span className={`mob-dot ${b.dot}`} />}
                  </div>
                  <span className="mob-serif mob-num" style={{ fontSize: 14, color: "var(--m-ink-2)" }}>{b.health}</span>
                </div>
                <div style={{ fontSize: 12, color: "var(--m-ink-3)", marginBottom: 10 }}>{b.s}</div>
                <div className="mob-row" style={{ justifyContent: "space-between" }}>
                  <span style={{ fontSize: 12, color: b.dot === "straw" ? "var(--m-straw)" : b.dot === "clay" ? "var(--m-clay)" : "var(--m-ink-3)" }}>{b.flag}</span>
                  <span style={{ fontSize: 12, color: "var(--m-accent)", fontWeight: 500 }}>Open ›</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </IOSDevice>
  );
}

// ─── Batch detail · students ────────────────────────────────────────
function MTeacherBatchDetail() {
  const students = [
    { name: "Ayesha Rahman", avg: "88%", trend: "up",   tag: null,         tone: "ink" },
    { name: "Tahsin Karim",  avg: "76%", trend: "up",   tag: null,         tone: "ink" },
    { name: "Nadia Hossain", avg: "54%", trend: "up",   tag: "Improving",  tone: "sage" },
    { name: "Maya Begum",    avg: "62%", trend: "down", tag: null,         tone: "ink" },
    { name: "Lubna Akhtar",  avg: "42%", trend: "down", tag: "Attention",  tone: "clay" },
    { name: "Zayd Chowdhury",avg: "32%", trend: "down", tag: "Attention",  tone: "clay" },
    { name: "Imran Khan",    avg: "—",   trend: null,   tag: "Missed ×4",  tone: "clay" },
    { name: "Sara Iqbal",    avg: "—",   trend: null,   tag: "Input",      tone: "straw" },
  ];
  return (
    <IOSDevice title={null}>
      <div className="mob mob-screen" style={{ paddingBottom: 24 }}>
        <MNav
          title="AS Physics"
          sub="38 students · Saturday 4 PM"
          leading={<MBack label="Batches" />}
          trailing={<MIconBtn>···</MIconBtn>}
        />

        <div className="mob-col" style={{ padding: "0 16px", gap: 14 }}>
          <MSeg options={["Students", "Assignments", "Progress"]} value="Students" />

          {/* Join request banner */}
          <div className="mob-card" style={{ padding: 14, gap: 8 }}>
            <div className="mob-row" style={{ justifyContent: "space-between", marginBottom: 10 }}>
              <span style={{ fontSize: 12, color: "var(--m-ink-3)", letterSpacing: 0.08, textTransform: "uppercase", fontWeight: 600 }}>3 join requests</span>
              <span style={{ fontSize: 12, color: "var(--m-accent)", fontWeight: 500 }}>Review all</span>
            </div>
            <div className="mob-row" style={{ gap: -6 }}>
              {["Sajid H.", "Tania P.", "Mehedi R."].map((n, i) => (
                <div key={i} style={{ marginLeft: i ? -8 : 0, border: "2px solid var(--m-surface)", borderRadius: 999 }}>
                  <MInitials name={n} size={28} />
                </div>
              ))}
              <span style={{ flex: 1 }} />
              <MBtn kind="ink" size="sm">Accept all</MBtn>
            </div>
          </div>

          {/* Quick batch health */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
            <MStatTile label="Avg score" value="62%" tone="ink" />
            <MStatTile label="Sub. rate" value="85%" tone="ink" />
            <MStatTile label="Attention" value="5" tone="clay" />
          </div>

          <MGroupHeader action="Sort">Students · 38</MGroupHeader>
          <div className="mob-group">
            {students.map((s, i) => (
              <div key={i} className="mob-row-item">
                <MInitials name={s.name} size={36} tone={s.tone === "ink" ? "ink" : s.tone} />
                <div className="mob-col" style={{ flex: 1, gap: 2 }}>
                  <span style={{ fontSize: 14 }}>{s.name}</span>
                  {s.tag && <span style={{ fontSize: 11, color: `var(--m-${s.tone})` }}>{s.tag}</span>}
                </div>
                <div className="mob-row" style={{ gap: 4 }}>
                  <span className="mob-serif mob-num" style={{ fontSize: 13, color: s.avg === "—" ? "var(--m-ink-4)" : "var(--m-ink)" }}>{s.avg}</span>
                  {s.trend === "up"   && <span style={{ color: "var(--m-sage)", fontSize: 11 }}>↗</span>}
                  {s.trend === "down" && <span style={{ color: "var(--m-clay)", fontSize: 11 }}>↘</span>}
                </div>
                <span style={{ color: "var(--m-ink-4)", fontSize: 16 }}>›</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </IOSDevice>
  );
}

// ─── Create batch (Android) ─────────────────────────────────────────
function MTeacherCreateBatch() {
  return (
    <AndroidDevice title="New batch" large={false}>
      <div className="mob" style={{ minHeight: "100%", padding: "8px 16px 24px" }}>
        <h1 className="mob-serif" style={{ fontSize: 24, fontWeight: 500, marginTop: 4, marginBottom: 6 }}>
          Set up a batch
        </h1>
        <div className="mob-serif" style={{ fontSize: 14, color: "var(--m-ink-2)", lineHeight: 1.5, marginBottom: 24 }}>
          A batch is where you run assignments, see tracking, and manage students.
        </div>

        <MGroupHeader>Basics</MGroupHeader>
        <div className="mob-group">
          <div className="mob-row-item">
            <div className="mob-col" style={{ flex: 1, gap: 2 }}>
              <span style={{ fontSize: 11, color: "var(--m-ink-3)" }}>Batch name</span>
              <span style={{ fontSize: 15, color: "var(--m-ink)" }}>AS Physics — Saturday 4 PM</span>
            </div>
          </div>
          <div className="mob-row-item">
            <div className="mob-col" style={{ flex: 1, gap: 2 }}>
              <span style={{ fontSize: 11, color: "var(--m-ink-3)" }}>Subject</span>
              <span style={{ fontSize: 15, color: "var(--m-ink)" }}>Physics · CIE 9702 (AS)</span>
            </div>
            <span style={{ color: "var(--m-ink-4)" }}>›</span>
          </div>
          <div className="mob-row-item">
            <div className="mob-col" style={{ flex: 1, gap: 2 }}>
              <span style={{ fontSize: 11, color: "var(--m-ink-3)" }}>Meets</span>
              <span style={{ fontSize: 15, color: "var(--m-ink)" }}>Saturdays · 4 PM</span>
            </div>
            <span style={{ color: "var(--m-ink-4)" }}>›</span>
          </div>
        </div>

        <div style={{ height: 28 }} />

        <MGroupHeader>Invite students after</MGroupHeader>
        <div className="mob-group">
          <div className="mob-row-item">
            <div style={{ width: 32, height: 32, borderRadius: 8, background: "var(--m-surface-2)", display: "grid", placeItems: "center", fontSize: 14 }}>↗</div>
            <span style={{ flex: 1, fontSize: 14 }}>Share join link</span>
            <span style={{ color: "var(--m-ink-4)" }}>›</span>
          </div>
          <div className="mob-row-item">
            <div style={{ width: 32, height: 32, borderRadius: 8, background: "var(--m-surface-2)", display: "grid", placeItems: "center", fontSize: 14 }}>⊞</div>
            <span style={{ flex: 1, fontSize: 14 }}>Show QR code</span>
            <span style={{ color: "var(--m-ink-4)" }}>›</span>
          </div>
        </div>

        <div style={{ marginTop: 28 }}>
          <MBtn full kind="ink">Create batch</MBtn>
        </div>
      </div>
    </AndroidDevice>
  );
}

Object.assign(window, {
  MTeacherSignIn, MTeacherOnboard1, MTeacherOnboard2, MTeacherCheckout, MTeacherReceipt,
  MTeacherHome, MTeacherBatchList, MTeacherBatchDetail, MTeacherCreateBatch,
});
