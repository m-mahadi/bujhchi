// Bujhchi — Web screens, part 6
// Missing web screens: Auth · Notifications · Settings · Held-batch detail ·
// Payment receipt · Parent-payer · Trial conversion · Recommended practice (student).

// ─── Sign in (teacher) ──────────────────────────────────────────────
function WebSignIn() {
  return (
    <div className="bj" style={{ width: 1320, height: 820, display: "grid", gridTemplateColumns: "1fr 1.1fr" }}>
      {/* Left: marketing */}
      <div style={{ padding: "60px 64px", background: "var(--bg-2)", borderRight: "1px solid var(--hairline)", display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
        <Logo size={18} />
        <div className="bj-col" style={{ gap: 18 }}>
          <Pill tone="ghost" style={{ alignSelf: "flex-start" }}>For teachers</Pill>
          <h1 className="bj-serif" style={{ fontSize: 40, fontWeight: 400, letterSpacing: -0.015, lineHeight: 1.1, maxWidth: 460 }}>
            See exactly which student is weak in what — across every batch you teach.
          </h1>
          <div className="bj-serif" style={{ fontSize: 15, color: "var(--ink-2)", lineHeight: 1.55, maxWidth: 460, textWrap: "pretty" }}>
            Bujhchi grades handwritten assignments against the mark scheme, then turns the results into durable tracking you'd never have time to maintain by hand.
          </div>
        </div>
        <div style={{ fontSize: 12, color: "var(--ink-3)" }}>Private beta · Bangladesh · CIE + Edexcel</div>
      </div>

      {/* Right: sign in form */}
      <div style={{ padding: "60px 80px", display: "flex", flexDirection: "column", justifyContent: "center" }}>
        <h2 className="bj-serif" style={{ fontSize: 28, fontWeight: 400, marginBottom: 8 }}>Sign in</h2>
        <div style={{ fontSize: 14, color: "var(--ink-2)", marginBottom: 32 }}>
          New here? <span style={{ color: "var(--accent)", fontWeight: 500, cursor: "pointer" }}>Create a teacher account →</span>
        </div>

        <div className="bj-col" style={{ gap: 16, maxWidth: 380 }}>
          <div className="bj-col" style={{ gap: 6 }}>
            <span style={{ fontSize: 11, letterSpacing: 0.08, textTransform: "uppercase", color: "var(--ink-3)", fontWeight: 600 }}>Email</span>
            <div style={{ padding: "10px 14px", border: "1px solid var(--hairline)", borderRadius: 8, background: "var(--surface)", fontSize: 14 }}>
              tahmid@bujhchi.app
            </div>
          </div>
          <div className="bj-col" style={{ gap: 6 }}>
            <div className="bj-row" style={{ justifyContent: "space-between" }}>
              <span style={{ fontSize: 11, letterSpacing: 0.08, textTransform: "uppercase", color: "var(--ink-3)", fontWeight: 600 }}>Password</span>
              <span style={{ fontSize: 12, color: "var(--accent)" }}>Forgot?</span>
            </div>
            <div style={{ padding: "10px 14px", border: "1.5px solid var(--ink)", borderRadius: 8, background: "var(--surface)", fontFamily: "var(--mono)", letterSpacing: 4 }}>
              ••••••••
            </div>
          </div>
          <div className="bj-row" style={{ gap: 8 }}>
            <span style={{ width: 16, height: 16, borderRadius: 4, border: "1.5px solid var(--ink)", background: "var(--ink)", display: "grid", placeItems: "center", color: "var(--bg)", fontSize: 10, fontWeight: 700 }}>✓</span>
            <span style={{ fontSize: 13, color: "var(--ink-2)" }}>Keep me signed in</span>
          </div>

          <Btn kind="primary" size="md" style={{ marginTop: 8, padding: "12px 16px", justifyContent: "center" }}>Sign in</Btn>

          <div className="bj-row" style={{ gap: 16, alignItems: "center", margin: "8px 0" }}>
            <div style={{ flex: 1, height: 1, background: "var(--hairline)" }} />
            <span style={{ fontSize: 11, letterSpacing: 0.08, textTransform: "uppercase", color: "var(--ink-3)" }}>or</span>
            <div style={{ flex: 1, height: 1, background: "var(--hairline)" }} />
          </div>

          <div className="bj-col" style={{ gap: 10 }}>
            <Btn kind="ghost" size="md" style={{ width: "100%", justifyContent: "center" }}>Continue with Google</Btn>
            <Btn kind="ghost" size="md" style={{ width: "100%", justifyContent: "center" }}>Continue with Apple</Btn>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Student sign up + join batch ───────────────────────────────────
function WebStudentJoin() {
  return (
    <div className="bj bj-dark" style={{ width: 1320, height: 820, display: "grid", gridTemplateColumns: "1.1fr 1fr" }}>
      <div style={{ padding: "64px 80px", display: "flex", flexDirection: "column", justifyContent: "center" }}>
        <Logo size={18} color="var(--ink)" />
        <div style={{ height: 40 }} />
        <Pill tone="ghost" style={{ alignSelf: "flex-start", marginBottom: 16 }}>Joining a batch</Pill>
        <h1 className="bj-serif" style={{ fontSize: 38, fontWeight: 400, letterSpacing: -0.015, lineHeight: 1.1, marginBottom: 18 }}>
          Mr. Tahmid invited you.
        </h1>
        <div className="bj-serif" style={{ fontSize: 16, color: "var(--ink-2)", lineHeight: 1.5, marginBottom: 30, maxWidth: 460 }}>
          Create your Bujhchi account to join <span style={{ color: "var(--ink)" }}>AS Physics · Saturday 4 PM</span> with 38 other students.
        </div>

        <div className="bj-card" style={{ padding: 22, maxWidth: 460, marginBottom: 24, background: "var(--surface)", borderColor: "var(--hairline)" }}>
          <div className="bj-row" style={{ gap: 14 }}>
            <Initials name="Tahmid Hasan" size={48} />
            <div className="bj-col" style={{ gap: 4 }}>
              <span style={{ fontSize: 14, fontWeight: 500 }}>Mr. Tahmid Hasan</span>
              <span style={{ fontSize: 12, color: "var(--ink-3)" }}>Physics · CIE 9702 · 4 batches</span>
            </div>
          </div>
        </div>

        <div className="bj-col" style={{ gap: 6, fontSize: 12, color: "var(--ink-3)", maxWidth: 460 }}>
          <div className="bj-row" style={{ gap: 8 }}><span className="bj-dot accent" style={{ marginTop: 5, background: "var(--accent)" }} />One account for all your teachers and self-practice (Aug 15)</div>
          <div className="bj-row" style={{ gap: 8 }}><span className="bj-dot accent" style={{ marginTop: 5, background: "var(--accent)" }} />Free for teacher-assigned work — pay only for your own practice papers</div>
        </div>
      </div>

      <div style={{ padding: "64px 64px", background: "var(--bg-2)", borderLeft: "1px solid var(--hairline)", display: "flex", flexDirection: "column", justifyContent: "center" }}>
        <h2 className="bj-serif" style={{ fontSize: 26, fontWeight: 400, marginBottom: 8 }}>Create your account</h2>
        <div style={{ fontSize: 14, color: "var(--ink-2)", marginBottom: 28 }}>You'll join the batch right after.</div>

        <div className="bj-col" style={{ gap: 14, maxWidth: 400 }}>
          {[
            { label: "Your name", value: "Nadia Hossain" },
            { label: "Email or phone", value: "nadia.h@example.com" },
            { label: "Password", value: "••••••••", mono: true },
          ].map((f, i) => (
            <div key={i} className="bj-col" style={{ gap: 6 }}>
              <span style={{ fontSize: 11, letterSpacing: 0.08, textTransform: "uppercase", color: "var(--ink-3)", fontWeight: 600 }}>{f.label}</span>
              <div style={{ padding: "10px 14px", border: "1px solid var(--hairline)", borderRadius: 8, background: "var(--surface)", fontSize: 14, fontFamily: f.mono ? "var(--mono)" : "inherit", letterSpacing: f.mono ? 4 : 0 }}>{f.value}</div>
            </div>
          ))}

          <Btn kind="primary" size="md" style={{
            background: "var(--accent)", color: "var(--bg)", borderColor: "var(--accent)",
            justifyContent: "center", padding: "12px 16px", marginTop: 12,
          }}>Create account &amp; join batch</Btn>
          <div style={{ textAlign: "center", fontSize: 13, color: "var(--ink-2)", marginTop: 8 }}>
            Have an account? <span style={{ color: "var(--accent)", fontWeight: 500 }}>Sign in</span>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Notifications inbox (teacher) ──────────────────────────────────
function WebNotifications() {
  const items = [
    { kind: "diagnosis", t: "Mechanics — Forces & Motion is ready", s: "AS Physics · Saturday 4 PM · 31 of 38 submitted", when: "2 hours ago", unread: true,  tone: "sage" },
    { kind: "held",      t: "A2 Physics · Capacitance is held",      s: "Needs 42 more checks to release results to 21 students", when: "5 hours ago", unread: true, tone: "straw" },
    { kind: "join",      t: "3 students requested to join AS Physics", s: "Sajid Hossain, Tania Pervin, Mehedi Rahman", when: "Yesterday", unread: true,  tone: "ink" },
    { kind: "diagnosis", t: "Thermal Physics — Heat Transfer ready",  s: "O-Level Physics · 39 of 41 submitted",       when: "Yesterday", unread: false, tone: "sage" },
    { kind: "renewal",   t: "Plan renews in 19 days",                  s: "৳ 2,000 will be charged on 20 Jun via bKash · 01XXX XX1234", when: "2d ago",  unread: false, tone: "ink" },
    { kind: "share",     t: "Nadia Hossain shared a self-practice result", s: "CIE 9702/22 · Oct/Nov 2023 · 42/60",  when: "3d ago",  unread: false, tone: "ink" },
    { kind: "topup",     t: "1,500 top-up credits added",                s: "৳ 2,700 via bKash · expires 19 Aug",       when: "1 week ago", unread: false, tone: "ink" },
  ];
  return (
    <div className="bj" style={{ width: 1320, height: 820, display: "flex", flexDirection: "column" }}>
      <WebTopBar />
      <main style={{ flex: 1, padding: "26px 56px 40px", overflow: "hidden", display: "grid", gridTemplateColumns: "260px 1fr", gap: 36 }}>
        {/* Filters */}
        <aside>
          <Crumbs items={["Notifications"]} />
          <h1 className="bj-serif" style={{ fontSize: 26, fontWeight: 400, marginTop: 16, marginBottom: 24 }}>Inbox</h1>

          <div className="bj-col" style={{ gap: 4 }}>
            {[
              { l: "All",          c: 7,  on: true },
              { l: "Unread",       c: 3,  on: false },
              { l: "Diagnosis",    c: 4,  on: false, tone: "sage" },
              { l: "Held batches", c: 1,  on: false, tone: "straw" },
              { l: "Join requests",c: 2,  on: false, tone: "ink" },
              { l: "Billing",      c: 6,  on: false, tone: "ink" },
              { l: "Shared by students", c: 3, on: false, tone: "ink" },
            ].map((f, i) => (
              <div key={i} className="bj-row" style={{
                padding: "9px 12px", borderRadius: 6, gap: 10, justifyContent: "space-between",
                background: f.on ? "var(--surface)" : "transparent",
                border: f.on ? "1px solid var(--hairline)" : "1px solid transparent",
              }}>
                <span style={{ fontSize: 13, color: f.on ? "var(--ink)" : "var(--ink-2)", fontWeight: f.on ? 500 : 400 }}>{f.l}</span>
                <span style={{ fontSize: 11, color: "var(--ink-3)", fontFamily: "var(--mono)" }}>{f.c}</span>
              </div>
            ))}
          </div>

          <div style={{ marginTop: 28 }}>
            <Btn kind="ghost" size="sm" style={{ width: "100%", justifyContent: "center" }}>Mark all read</Btn>
          </div>
        </aside>

        {/* Items */}
        <section className="bj-card" style={{ padding: 0, overflow: "auto" }}>
          {items.map((n, i) => (
            <div key={i} className="bj-row" style={{
              padding: "16px 22px", gap: 16, alignItems: "flex-start",
              borderBottom: i < items.length - 1 ? "1px solid var(--hairline)" : "none",
              background: n.unread ? "var(--bg-2)" : "transparent",
            }}>
              <div style={{
                width: 36, height: 36, borderRadius: 10,
                background: `var(--${n.tone}-soft)`, color: `var(--${n.tone})`,
                display: "grid", placeItems: "center", fontSize: 14, fontWeight: 600, flexShrink: 0,
              }}>
                {n.kind === "diagnosis" ? "◇"
                  : n.kind === "held" ? "!"
                  : n.kind === "join" ? "+"
                  : n.kind === "renewal" ? "↻"
                  : n.kind === "share" ? "↗"
                  : n.kind === "topup" ? "৳"
                  : "○"}
              </div>
              <div className="bj-col" style={{ flex: 1, gap: 4 }}>
                <div className="bj-row" style={{ gap: 10, alignItems: "baseline" }}>
                  <span style={{ fontSize: 14, color: "var(--ink)", fontWeight: n.unread ? 500 : 400 }}>{n.t}</span>
                  {n.unread && <span style={{ width: 7, height: 7, borderRadius: 999, background: "var(--accent)" }} />}
                </div>
                <span style={{ fontSize: 12, color: "var(--ink-2)", lineHeight: 1.45 }}>{n.s}</span>
              </div>
              <div className="bj-col" style={{ alignItems: "flex-end", gap: 8 }}>
                <span style={{ fontSize: 11, color: "var(--ink-3)" }}>{n.when}</span>
                <span style={{ fontSize: 12, color: "var(--accent)", fontWeight: 500 }}>Open →</span>
              </div>
            </div>
          ))}
        </section>
      </main>
    </div>
  );
}

// ─── Settings · teacher ─────────────────────────────────────────────
function WebSettings() {
  return (
    <div className="bj" style={{ width: 1320, height: 900, display: "flex", flexDirection: "column" }}>
      <WebTopBar />
      <main style={{ flex: 1, padding: "26px 56px 40px", overflow: "hidden", display: "grid", gridTemplateColumns: "240px 1fr", gap: 36 }}>
        <aside>
          <Crumbs items={["Settings"]} />
          <h1 className="bj-serif" style={{ fontSize: 26, fontWeight: 400, marginTop: 16, marginBottom: 24 }}>Settings</h1>
          <div className="bj-col" style={{ gap: 2 }}>
            {[
              { l: "Profile",       on: false },
              { l: "Plan & billing", on: true },
              { l: "Workspace",     on: false },
              { l: "Payment methods", on: false },
              { l: "Receipts & history", on: false },
              { l: "Notifications", on: false },
              { l: "Privacy",       on: false },
              { l: "About",         on: false },
            ].map((r, i) => (
              <div key={i} className="bj-row" style={{
                padding: "9px 12px", borderRadius: 6, fontSize: 13,
                background: r.on ? "var(--surface)" : "transparent",
                border: r.on ? "1px solid var(--hairline)" : "1px solid transparent",
                color: r.on ? "var(--ink)" : "var(--ink-2)",
                fontWeight: r.on ? 500 : 400,
              }}>{r.l}</div>
            ))}
          </div>
        </aside>

        <section className="bj-col" style={{ gap: 28 }}>
          <h2 className="bj-serif" style={{ fontSize: 22, fontWeight: 500 }}>Plan &amp; billing</h2>

          {/* Active plan */}
          <div className="bj-card" style={{ padding: 24 }}>
            <div className="bj-row" style={{ justifyContent: "space-between", marginBottom: 18 }}>
              <div className="bj-col" style={{ gap: 4 }}>
                <span style={{ fontSize: 11, letterSpacing: 0.12, textTransform: "uppercase", color: "var(--ink-3)", fontWeight: 600 }}>Active plan</span>
                <span className="bj-serif" style={{ fontSize: 20, fontWeight: 500 }}>30-day plan</span>
              </div>
              <div className="bj-row" style={{ gap: 8 }}>
                <Pill tone="sage">Active · 19 days left</Pill>
                <Btn kind="ghost" size="sm">Cancel</Btn>
              </div>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 14, paddingTop: 18, borderTop: "1px solid var(--hairline)" }}>
              <div className="bj-col" style={{ gap: 4 }}>
                <span style={{ fontSize: 11, color: "var(--ink-3)" }}>Renews</span>
                <span className="bj-serif" style={{ fontSize: 15 }}>20 Jun, 2026</span>
              </div>
              <div className="bj-col" style={{ gap: 4 }}>
                <span style={{ fontSize: 11, color: "var(--ink-3)" }}>Auto-renew</span>
                <span style={{ fontSize: 14, color: "var(--ink)" }}>On · bKash</span>
              </div>
              <div className="bj-col" style={{ gap: 4 }}>
                <span style={{ fontSize: 11, color: "var(--ink-3)" }}>Monthly</span>
                <span className="bj-serif bj-num" style={{ fontSize: 15 }}>৳ 2,000</span>
              </div>
              <div className="bj-col" style={{ gap: 4 }}>
                <span style={{ fontSize: 11, color: "var(--ink-3)" }}>Member since</span>
                <span style={{ fontSize: 14 }}>Apr 2026</span>
              </div>
            </div>
          </div>

          {/* Credits */}
          <div className="bj-card" style={{ padding: 24 }}>
            <SectionHead kicker="Answer checks" title="Your balance" action={<Btn kind="primary" size="sm">Top up</Btn>} />
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 18, marginTop: 8 }}>
              <div>
                <div className="bj-row" style={{ justifyContent: "space-between", marginBottom: 6 }}>
                  <span style={{ fontSize: 12, color: "var(--ink-3)" }}>Included this period</span>
                  <span className="bj-serif bj-num" style={{ fontSize: 16 }}>312 of 500</span>
                </div>
                <ScoreBar value={312} max={500} tone="accent" />
                <div style={{ fontSize: 11, color: "var(--ink-3)", marginTop: 6 }}>Resets 20 Jun</div>
              </div>
              <div className="bj-col" style={{ gap: 6 }}>
                <div className="bj-row" style={{ justifyContent: "space-between" }}>
                  <span style={{ fontSize: 12, color: "var(--ink-3)" }}>Top-up credits</span>
                  <span className="bj-serif bj-num" style={{ fontSize: 16 }}>1,200</span>
                </div>
                <div className="bj-col" style={{ fontSize: 11, color: "var(--ink-3)", gap: 4 }}>
                  <div className="bj-row" style={{ justifyContent: "space-between" }}>
                    <span>৳ 2,700 · 1,500 credits</span>
                    <span className="bj-mono">Expires 19 Aug</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Payment methods */}
          <div className="bj-card" style={{ padding: 24 }}>
            <SectionHead kicker="Payment" title="Methods" action={<span style={{ fontSize: 12, color: "var(--accent)" }}>+ Add method</span>} />
            <div className="bj-col" style={{ gap: 0 }}>
              {[
                { m: "bKash", id: "01XXX XX1234", on: true },
                { m: "Visa", id: "•••• 4242 · exp 09/27", on: false },
              ].map((p, i) => (
                <div key={i} className="bj-row" style={{ padding: "12px 0", borderBottom: i < 1 ? "1px solid var(--hairline)" : "none", gap: 12 }}>
                  <div style={{ width: 36, height: 24, borderRadius: 4, background: "var(--surface-2)", display: "grid", placeItems: "center", fontSize: 10, fontFamily: "var(--mono)", color: "var(--ink-2)" }}>{p.m.slice(0,2)}</div>
                  <div className="bj-col" style={{ flex: 1, gap: 2 }}>
                    <span style={{ fontSize: 13 }}>{p.m}</span>
                    <span style={{ fontSize: 11, color: "var(--ink-3)" }}>{p.id}</span>
                  </div>
                  {p.on && <Pill tone="ink">Default</Pill>}
                </div>
              ))}
            </div>
          </div>

          {/* Recent receipts */}
          <div className="bj-card" style={{ padding: 24 }}>
            <SectionHead kicker="Recent" title="Receipts" action={<span style={{ fontSize: 12, color: "var(--accent)" }}>View all</span>} />
            <div className="bj-col">
              {[
                { d: "21 May 2026", t: "30-day plan", a: "৳ 2,000", id: "BJ-2A91F" },
                { d: "12 May 2026", t: "Top-up · 1,500 checks", a: "৳ 2,700", id: "BJ-7D1A2" },
                { d: "23 Apr 2026", t: "30-day plan", a: "৳ 2,000", id: "BJ-1F08C" },
              ].map((r, i, arr) => (
                <div key={i} className="bj-row" style={{ padding: "10px 0", gap: 12, borderBottom: i < arr.length - 1 ? "1px solid var(--hairline)" : "none" }}>
                  <div className="bj-col" style={{ flex: 1, gap: 2 }}>
                    <span style={{ fontSize: 13 }}>{r.t}</span>
                    <span className="bj-mono" style={{ fontSize: 11, color: "var(--ink-3)" }}>{r.d} · RCP {r.id}</span>
                  </div>
                  <span className="bj-serif bj-num" style={{ fontSize: 14 }}>{r.a}</span>
                  <span style={{ fontSize: 12, color: "var(--accent)" }}>Open ↗</span>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}

// ─── Held-batch detail — Process now flow ──────────────────────────
function WebHeldBatchDetail() {
  return (
    <div className="bj" style={{ width: 1320, height: 820, display: "flex", flexDirection: "column" }}>
      <WebTopBar />
      <main style={{ flex: 1, padding: "26px 56px 40px", overflow: "hidden" }}>
        <div className="bj-row" style={{ justifyContent: "space-between", marginBottom: 22 }}>
          <Crumbs items={["A2 Physics", "Capacitance", "Held"]} />
          <Btn kind="ghost" size="sm">Read why</Btn>
        </div>

        <div className="bj-row" style={{ gap: 14, marginBottom: 26 }}>
          <Pill tone="ink">A2 Physics · Sun 6 PM</Pill>
          <Pill tone="straw">Held · insufficient credits</Pill>
          <Pill tone="ghost">21 of 24 submitted</Pill>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr", gap: 36 }}>
          <section>
            <h1 className="bj-serif" style={{ fontSize: 30, fontWeight: 400, marginBottom: 12, maxWidth: 640, lineHeight: 1.15 }}>
              Capacitance is waiting on 42 more checks.
            </h1>
            <div className="bj-serif" style={{ fontSize: 15, color: "var(--ink-2)", lineHeight: 1.55, maxWidth: 640, textWrap: "pretty", marginBottom: 28 }}>
              The deadline passed Monday. 21 students submitted 126 answers — but you only have 84 checks left in your balance. Top up to release results to everyone at once.
            </div>

            {/* Cost breakdown */}
            <div className="bj-card" style={{ padding: 22, marginBottom: 22 }}>
              <SectionHead kicker="Cost breakdown" title="What's needed" />
              <div className="bj-col" style={{ gap: 10 }}>
                <div className="bj-row" style={{ justifyContent: "space-between", fontSize: 13 }}>
                  <span style={{ color: "var(--ink-2)" }}>Students submitted</span>
                  <span className="bj-serif bj-num" style={{ fontSize: 14 }}>21</span>
                </div>
                <div className="bj-row" style={{ justifyContent: "space-between", fontSize: 13 }}>
                  <span style={{ color: "var(--ink-2)" }}>Answers to grade</span>
                  <span className="bj-serif bj-num" style={{ fontSize: 14 }}>126</span>
                </div>
                <div className="bj-row" style={{ justifyContent: "space-between", fontSize: 13 }}>
                  <span style={{ color: "var(--ink-2)" }}>Current balance</span>
                  <span className="bj-num" style={{ fontSize: 14 }}>84 checks</span>
                </div>
                <div className="bj-row" style={{ justifyContent: "space-between", fontSize: 13, paddingTop: 10, borderTop: "1px solid var(--hairline)" }}>
                  <span style={{ color: "var(--clay)" }}>Shortfall</span>
                  <span className="bj-serif bj-num" style={{ fontSize: 18, color: "var(--clay)" }}>−42 checks</span>
                </div>
              </div>
            </div>

            <div className="bj-row" style={{ gap: 12 }}>
              <Btn kind="ghost">Read held-batch policy</Btn>
              <Btn kind="primary">Top up &amp; process →</Btn>
            </div>

            <div style={{ marginTop: 26, padding: 16, borderRadius: 10, background: "var(--bg-2)" }}>
              <div className="bj-row" style={{ gap: 10, marginBottom: 8 }}>
                <span style={{ width: 6, height: 6, borderRadius: 999, background: "var(--ink-3)", marginTop: 7 }} />
                <span style={{ fontSize: 12, color: "var(--ink-2)" }}>Students currently see: <span className="bj-mono" style={{ color: "var(--ink)" }}>Awaiting teacher processing</span> — not "Processing".</span>
              </div>
              <div className="bj-row" style={{ gap: 10 }}>
                <span style={{ width: 6, height: 6, borderRadius: 999, background: "var(--ink-3)", marginTop: 7 }} />
                <span style={{ fontSize: 12, color: "var(--ink-2)" }}>Top-up doesn't auto-release — you'll be asked to press <span style={{ color: "var(--ink)" }}>Process now</span>.</span>
              </div>
            </div>
          </section>

          {/* Right: 3 students preview */}
          <aside>
            <SectionHead kicker="Submitted students" title="21 waiting · 3 missed" />
            <div className="bj-card" style={{ padding: 0 }}>
              {[
                { n: "Rifat Hasan",  s: "6 answers · last 3 hrs before deadline" },
                { n: "Sumaiya Nasreen", s: "6 answers" },
                { n: "Ankur Saha",      s: "6 answers" },
                { n: "Priti Roy",       s: "6 answers" },
                { n: "Imran Khan",      s: "Did not submit", missed: true },
                { n: "Sabira Khanam",   s: "Did not submit", missed: true },
              ].map((s, i, arr) => (
                <div key={i} className="bj-row" style={{
                  padding: "12px 16px", gap: 10,
                  borderBottom: i < arr.length - 1 ? "1px solid var(--hairline)" : "none",
                  background: s.missed ? "oklch(0.985 0.012 28)" : "transparent",
                }}>
                  <Initials name={s.n} size={28} tone={s.missed ? "clay" : "ink"} />
                  <div className="bj-col" style={{ flex: 1, gap: 2 }}>
                    <span style={{ fontSize: 13 }}>{s.n}</span>
                    <span style={{ fontSize: 11, color: "var(--ink-3)" }}>{s.s}</span>
                  </div>
                </div>
              ))}
              <div className="bj-row" style={{ padding: "10px 14px", justifyContent: "center", background: "var(--bg-2)", fontSize: 11, color: "var(--ink-3)" }}>
                + 17 more submitted students
              </div>
            </div>
          </aside>
        </div>
      </main>
    </div>
  );
}

// ─── Process now confirmation — after top-up ───────────────────────
function WebProcessNow() {
  return (
    <div className="bj" style={{ width: 1320, height: 820, position: "relative", overflow: "hidden" }}>
      <div style={{ position: "absolute", inset: 0, filter: "blur(2px)", opacity: 0.4 }}>
        <WebTopBar />
      </div>
      <div style={{ position: "absolute", inset: 0, background: "oklch(0.22 0.008 80 / 0.32)" }} />

      <div style={{
        position: "absolute", top: "50%", left: "50%", transform: "translate(-50%, -50%)",
        width: 560, background: "var(--surface)", borderRadius: 16,
        border: "1px solid var(--hairline-strong)", overflow: "hidden",
        boxShadow: "0 24px 60px oklch(0.22 0.008 80 / 0.15)",
      }}>
        <div style={{ padding: 32 }}>
          <Pill tone="sage" style={{ marginBottom: 14 }}>Top-up successful · +1,500 checks</Pill>
          <h2 className="bj-serif" style={{ fontSize: 26, fontWeight: 400, lineHeight: 1.2, marginBottom: 12, textWrap: "pretty" }}>
            Release Capacitance results now?
          </h2>
          <div className="bj-serif" style={{ fontSize: 14, color: "var(--ink-2)", lineHeight: 1.55, marginBottom: 22 }}>
            Bujhchi will grade 126 answers from 21 students. You'll see Class Diagnosis when it's done — usually under 90 seconds.
          </div>

          <div className="bj-card" style={{ padding: 16, background: "var(--bg-2)" }}>
            <div className="bj-col" style={{ gap: 8, fontSize: 13 }}>
              <div className="bj-row" style={{ justifyContent: "space-between" }}>
                <span style={{ color: "var(--ink-3)" }}>Answers to grade</span>
                <span className="bj-num">126</span>
              </div>
              <div className="bj-row" style={{ justifyContent: "space-between" }}>
                <span style={{ color: "var(--ink-3)" }}>Cost</span>
                <span className="bj-num">126 checks</span>
              </div>
              <div className="bj-row" style={{ justifyContent: "space-between" }}>
                <span style={{ color: "var(--ink-3)" }}>Balance after</span>
                <span className="bj-num" style={{ color: "var(--ink)" }}>1,458 checks</span>
              </div>
            </div>
          </div>

          <div className="bj-row" style={{ gap: 12, marginTop: 22 }}>
            <Btn kind="ghost" size="md" style={{ flex: 1, justifyContent: "center" }}>Wait</Btn>
            <Btn kind="primary" size="md" style={{ flex: 2, justifyContent: "center", padding: "12px 16px" }}>Process now</Btn>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Receipt page (web) ────────────────────────────────────────────
function WebReceipt() {
  return (
    <div className="bj" style={{ width: 1320, height: 820, display: "flex", flexDirection: "column", background: "var(--bg-2)" }}>
      <WebTopBar plain />
      <main style={{ flex: 1, padding: "32px 56px", display: "flex", justifyContent: "center" }}>
        <div style={{ width: 520, display: "flex", flexDirection: "column" }}>
          <div className="bj-col" style={{ alignItems: "center", marginBottom: 28 }}>
            <div style={{
              width: 56, height: 56, borderRadius: 999,
              background: "var(--sage-soft)", color: "var(--sage)",
              display: "grid", placeItems: "center",
              fontSize: 26, fontWeight: 600, marginBottom: 14,
            }}>✓</div>
            <h1 className="bj-serif" style={{ fontSize: 28, fontWeight: 400, textAlign: "center", lineHeight: 1.25, marginBottom: 8 }}>
              Workspace activated.
            </h1>
            <div className="bj-serif" style={{ fontSize: 14, color: "var(--ink-2)", textAlign: "center", maxWidth: 380, lineHeight: 1.5 }}>
              Your 30-day plan is live. 500 answer checks ready.
            </div>
          </div>

          <div className="bj-card" style={{ padding: 28, position: "relative" }}>
            <div className="bj-row" style={{ justifyContent: "space-between", marginBottom: 16 }}>
              <div className="bj-col" style={{ gap: 2 }}>
                <span style={{ fontSize: 11, letterSpacing: 0.12, textTransform: "uppercase", color: "var(--ink-3)", fontWeight: 600 }}>Receipt</span>
                <span className="bj-mono" style={{ fontSize: 12, color: "var(--ink-2)" }}>RCP · BJ-2A91F</span>
              </div>
              <Logo size={16} />
            </div>

            <div className="bj-col" style={{ gap: 10, fontSize: 13, padding: "16px 0", borderTop: "1px dashed var(--hairline-strong)", borderBottom: "1px dashed var(--hairline-strong)" }}>
              <div className="bj-row" style={{ justifyContent: "space-between" }}>
                <span style={{ color: "var(--ink-3)" }}>30-day teacher plan</span>
                <span className="bj-num">৳ 2,000.00</span>
              </div>
              <div className="bj-row" style={{ justifyContent: "space-between" }}>
                <span style={{ color: "var(--ink-3)" }}>Included answer checks</span>
                <span className="bj-num">500</span>
              </div>
              <div className="bj-row" style={{ justifyContent: "space-between" }}>
                <span style={{ color: "var(--ink-3)" }}>Plan period</span>
                <span>21 May → 20 Jun, 2026</span>
              </div>
              <div className="bj-row" style={{ justifyContent: "space-between" }}>
                <span style={{ color: "var(--ink-3)" }}>Paid via</span>
                <span>bKash · 01XXX XX1234</span>
              </div>
              <div className="bj-row" style={{ justifyContent: "space-between" }}>
                <span style={{ color: "var(--ink-3)" }}>Gateway txn</span>
                <span className="bj-mono" style={{ fontSize: 12 }}>SSL-9F1A82B7C</span>
              </div>
            </div>

            <div className="bj-row" style={{ justifyContent: "space-between", padding: "16px 0" }}>
              <span style={{ fontSize: 14, fontWeight: 500 }}>Total paid</span>
              <span className="bj-serif bj-num" style={{ fontSize: 22, fontWeight: 500 }}>৳ 2,000.00</span>
            </div>

            {/* QR for admin */}
            <div className="bj-row" style={{ marginTop: 8, paddingTop: 16, borderTop: "1px dashed var(--hairline-strong)", gap: 14, alignItems: "center" }}>
              <div style={{ width: 72, height: 72, borderRadius: 4, background:
                "linear-gradient(45deg, var(--ink) 25%, transparent 25%) 0 0/12px 12px, var(--surface)",
                border: "1px solid var(--hairline)" }} />
              <div className="bj-col" style={{ flex: 1, gap: 4 }}>
                <span style={{ fontSize: 12, color: "var(--ink-3)" }}>For support / refunds (admin only)</span>
                <span className="bj-mono" style={{ fontSize: 11, color: "var(--ink-2)" }}>bujhchi.app/r/RCP-BJ-2A91F-08C</span>
              </div>
              <span style={{ fontSize: 12, color: "var(--accent)", fontWeight: 500 }}>Email me</span>
            </div>
          </div>

          <div className="bj-row" style={{ gap: 12, marginTop: 24 }}>
            <Btn kind="ghost" size="md" style={{ flex: 1, justifyContent: "center" }}>Print</Btn>
            <Btn kind="primary" size="md" style={{ flex: 2, justifyContent: "center", padding: "12px 16px" }}>Go to workspace →</Btn>
          </div>
        </div>
      </main>
    </div>
  );
}

// ─── Parent-payer share link (Aug 15) ──────────────────────────────
function WebParentPayer() {
  return (
    <div className="bj bj-dark" style={{ width: 1320, height: 820, position: "relative", overflow: "hidden" }}>
      <div style={{ position: "absolute", inset: 0, filter: "blur(2px)", opacity: 0.3 }}>
        <StudentTopBar />
      </div>
      <div style={{ position: "absolute", inset: 0, background: "oklch(0.05 0.005 80 / 0.6)" }} />

      <div style={{
        position: "absolute", top: "50%", left: "50%", transform: "translate(-50%, -50%)",
        width: 620, background: "var(--surface)", borderRadius: 16,
        border: "1px solid var(--hairline-strong)", overflow: "hidden",
        boxShadow: "0 24px 80px black",
      }}>
        <div style={{ padding: 36 }}>
          <Pill tone="ghost" style={{ marginBottom: 14 }}>Pay later · 24h link</Pill>
          <h2 className="bj-serif" style={{ fontSize: 26, fontWeight: 400, lineHeight: 1.2, marginBottom: 10 }}>
            Ask a parent to pay for you.
          </h2>
          <div className="bj-serif" style={{ fontSize: 14, color: "var(--ink-2)", lineHeight: 1.55, marginBottom: 24 }}>
            Send this link or QR. They can pay on their own device. The 5-paper pack lands in your account when they're done.
          </div>

          {/* Link */}
          <div className="bj-row" style={{ padding: "12px 14px", background: "var(--bg-2)", border: "1px solid var(--hairline)", borderRadius: 10, marginBottom: 16, gap: 10 }}>
            <span className="bj-mono" style={{ fontSize: 12, color: "var(--ink)", flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              bujhchi.app/pay/nadia-h/PK-5p-9F02A1
            </span>
            <Btn kind="ghost" size="sm" style={{ borderColor: "var(--hairline-strong)" }}>Copy</Btn>
          </div>

          <div className="bj-row" style={{ gap: 18 }}>
            {/* QR */}
            <div style={{
              width: 140, height: 140, borderRadius: 8,
              background: "linear-gradient(45deg, var(--ink) 25%, transparent 25%) 0 0/16px 16px, white",
              border: "1px solid var(--hairline)", flexShrink: 0,
            }} />
            <div className="bj-col" style={{ flex: 1, gap: 14 }}>
              <div className="bj-col" style={{ gap: 4 }}>
                <span style={{ fontSize: 11, letterSpacing: 0.12, textTransform: "uppercase", color: "var(--ink-3)", fontWeight: 600 }}>Pack</span>
                <span className="bj-serif" style={{ fontSize: 18 }}>5 practice papers</span>
                <span className="bj-serif bj-num" style={{ fontSize: 18, color: "var(--accent)" }}>৳ 599</span>
              </div>
              <div className="bj-col" style={{ gap: 4, fontSize: 12, color: "var(--ink-3)" }}>
                <div>Beneficiary <span style={{ color: "var(--ink-2)" }}>Nadia Hossain</span></div>
                <div>Link expires <span className="bj-mono" style={{ color: "var(--ink-2)" }}>tomorrow 4:32 PM</span></div>
              </div>
            </div>
          </div>

          <div className="bj-row" style={{ gap: 8, marginTop: 22, padding: "12px 14px", background: "var(--bg-2)", borderRadius: 8 }}>
            <span style={{ fontSize: 12, color: "var(--ink-3)", lineHeight: 1.5 }}>
              Parent pays via bKash, Nagad, or card. Apple In-App Purchase is iPhone-only and lives separately.
            </span>
          </div>

          <div className="bj-row" style={{ gap: 10, marginTop: 24 }}>
            <Btn kind="ghost" style={{ flex: 1, justifyContent: "center", borderColor: "var(--hairline-strong)" }}>Send via WhatsApp</Btn>
            <Btn kind="primary" style={{ flex: 1, justifyContent: "center", background: "var(--accent)", color: "var(--bg)", borderColor: "var(--accent)" }}>Email link</Btn>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Trial → paid conversion (student web) ─────────────────────────
function WebStudentTrialConvert() {
  return (
    <div className="bj bj-dark" style={{ width: 1320, height: 820, position: "relative", overflow: "hidden" }}>
      <div style={{ position: "absolute", inset: 0, filter: "blur(2px)", opacity: 0.3 }}>
        <StudentTopBar />
      </div>
      <div style={{ position: "absolute", inset: 0, background: "oklch(0.05 0.005 80 / 0.6)" }} />

      <div style={{
        position: "absolute", top: "50%", left: "50%", transform: "translate(-50%, -50%)",
        width: 620, background: "var(--surface)", borderRadius: 16,
        border: "1px solid var(--hairline-strong)", overflow: "hidden",
        boxShadow: "0 24px 80px black",
      }}>
        <div style={{ padding: 36 }}>
          <Pill tone="ghost" style={{ marginBottom: 14 }}>Free trial complete · 2 questions graded</Pill>
          <h2 className="bj-serif" style={{ fontSize: 28, fontWeight: 400, lineHeight: 1.2, marginBottom: 14 }}>
            Keep going on this paper?
          </h2>
          <div className="bj-serif" style={{ fontSize: 15, color: "var(--ink-2)", lineHeight: 1.55, marginBottom: 24, textWrap: "pretty" }}>
            You've finished the 2 free questions on <span style={{ color: "var(--ink)" }}>CIE 9702/22 · Oct/Nov 2023</span>. To continue from Q3, buy a pack — we'll convert this trial into a paid unlock and keep your answers.
          </div>

          {/* What happens */}
          <div className="bj-card" style={{ padding: 16, background: "var(--bg-2)", borderColor: "var(--hairline)", marginBottom: 22 }}>
            <div className="bj-col" style={{ gap: 10 }}>
              {[
                { l: "Your trial session becomes paper 1 of your new pack", tone: "sage" },
                { l: "Your 2 graded answers stay — no replay needed",       tone: "sage" },
                { l: "Pack remaining after conversion: 4 of 5",              tone: "ink" },
              ].map((r, i) => (
                <div key={i} className="bj-row" style={{ gap: 12 }}>
                  <span className={`bj-dot ${r.tone}`} style={{ marginTop: 6 }} />
                  <span style={{ fontSize: 13, color: "var(--ink-2)" }}>{r.l}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Picker */}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10, marginBottom: 22 }}>
            {[
              { p: 3,  pr: 399 },
              { p: 5,  pr: 599, on: true },
              { p: 10, pr: 999 },
            ].map((pk, i) => (
              <div key={i} style={{
                padding: 14, borderRadius: 10, textAlign: "center",
                background: pk.on ? "var(--surface-2)" : "var(--bg-2)",
                border: pk.on ? "1.5px solid var(--accent)" : "1px solid var(--hairline)",
              }}>
                <div className="bj-serif bj-num" style={{ fontSize: 22, fontWeight: 500 }}>{pk.p}</div>
                <div style={{ fontSize: 11, color: "var(--ink-3)" }}>papers</div>
                <div className="bj-serif bj-num" style={{ fontSize: 14, color: "var(--accent)", marginTop: 6 }}>৳ {pk.pr}</div>
              </div>
            ))}
          </div>

          <div className="bj-row" style={{ gap: 12 }}>
            <Btn kind="ghost" style={{ flex: 1, justifyContent: "center", borderColor: "var(--hairline-strong)" }}>Start a different paper</Btn>
            <Btn kind="primary" style={{ flex: 2, justifyContent: "center", background: "var(--accent)", color: "var(--bg)", borderColor: "var(--accent)" }}>
              Buy 5 papers · ৳ 599 &amp; continue
            </Btn>
          </div>

          <div style={{ fontSize: 11, color: "var(--ink-3)", textAlign: "center", marginTop: 14, lineHeight: 1.5 }}>
            If you start a different paper, this trial stays in your history as <span className="bj-mono" style={{ color: "var(--ink-2)" }}>Trial</span> for 30 days.
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Recommended practice — student receives ──────────────────────
function WebRecommendedPracticeCard() {
  return (
    <div className="bj bj-dark" style={{ width: 1320, height: 820, display: "flex", flexDirection: "column" }}>
      <StudentTopBar papers={4} />
      <main style={{ flex: 1, padding: "32px 56px", overflow: "hidden" }}>
        <Crumbs items={["My work", "Recommended practice"]} />
        <div style={{ height: 22 }} />

        <div className="bj-row" style={{ gap: 22, alignItems: "flex-end", marginBottom: 30 }}>
          <div className="bj-col" style={{ gap: 8 }}>
            <Pill tone="ghost">From Mr. Tahmid · 2h ago</Pill>
            <h1 className="bj-serif" style={{ fontSize: 30, fontWeight: 400, lineHeight: 1.15 }}>
              A practice paper from your teacher.
            </h1>
            <div className="bj-serif" style={{ fontSize: 15, color: "var(--ink-2)", maxWidth: 720, lineHeight: 1.5, textWrap: "pretty" }}>
              You decide whether to take it. It's a full paper — uses 1 unlock from your pack. Private by default; you can share results with Mr. Tahmid after.
            </div>
          </div>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr", gap: 32 }}>
          <div style={{
            padding: 28, borderRadius: 16,
            background: "linear-gradient(135deg, oklch(0.26 0.04 78), oklch(0.22 0.02 78))",
            border: "1px solid oklch(0.38 0.05 78)",
          }}>
            <div className="bj-row" style={{ gap: 22, alignItems: "center", marginBottom: 22 }}>
              <div style={{ width: 84, height: 108, borderRadius: 6, background: "var(--bg-2)", border: "1px solid var(--hairline-strong)", display: "grid", placeItems: "center", fontFamily: "var(--mono)", fontSize: 14, color: "var(--ink-3)", flexShrink: 0 }}>P2</div>
              <div className="bj-col" style={{ gap: 4 }}>
                <span className="bj-mono" style={{ fontSize: 11, color: "var(--ink-3)" }}>CIE 9702/22 · Oct/Nov 2023</span>
                <h2 className="bj-serif" style={{ fontSize: 22, fontWeight: 500 }}>Physics Paper 2</h2>
                <div style={{ fontSize: 12, color: "var(--ink-3)" }}>8 questions · 60 marks</div>
              </div>
            </div>

            <div className="bj-card" style={{ padding: 16, background: "var(--bg-2)", borderColor: "var(--hairline)", marginBottom: 20 }}>
              <div style={{ fontSize: 11, letterSpacing: 0.12, textTransform: "uppercase", color: "var(--accent)", fontWeight: 600, marginBottom: 6 }}>Mr. Tahmid says</div>
              <div className="bj-serif" style={{ fontSize: 14, color: "var(--ink)", lineHeight: 1.55, textWrap: "pretty" }}>
                Try the mechanics section first. Pay attention to units in your final answer — that's where most of you lost marks last week.
              </div>
            </div>

            <div className="bj-row" style={{ gap: 12 }}>
              <Btn kind="ghost" style={{ flex: 1, justifyContent: "center", borderColor: "var(--hairline-strong)" }}>Decline</Btn>
              <Btn kind="primary" style={{ flex: 2, justifyContent: "center", background: "var(--accent)", color: "var(--bg)", borderColor: "var(--accent)" }}>
                Use 1 paper to start
              </Btn>
            </div>
          </div>

          {/* Right: details */}
          <aside className="bj-col" style={{ gap: 22 }}>
            <div className="bj-card" style={{ padding: 18, background: "var(--surface)", borderColor: "var(--hairline)" }}>
              <SectionHead kicker="What you'll spend" title="From your pack" />
              <div className="bj-col" style={{ gap: 10, fontSize: 13 }}>
                <div className="bj-row" style={{ justifyContent: "space-between" }}>
                  <span style={{ color: "var(--ink-3)" }}>Cost</span>
                  <span>1 paper unlock</span>
                </div>
                <div className="bj-row" style={{ justifyContent: "space-between" }}>
                  <span style={{ color: "var(--ink-3)" }}>Pack remaining</span>
                  <span className="bj-num">4 papers</span>
                </div>
                <div className="bj-row" style={{ justifyContent: "space-between" }}>
                  <span style={{ color: "var(--ink-3)" }}>Pack expires</span>
                  <span className="bj-mono">19 Jun</span>
                </div>
              </div>
            </div>

            <div className="bj-card" style={{ padding: 18, background: "var(--surface)", borderColor: "var(--hairline)" }}>
              <SectionHead kicker="Privacy" title="Who sees what" />
              <div className="bj-col" style={{ gap: 10, fontSize: 12, color: "var(--ink-2)", lineHeight: 1.5 }}>
                <div className="bj-row" style={{ gap: 10 }}><span className="bj-dot sage" style={{ marginTop: 5 }} />Mr. Tahmid sees only that you started or completed</div>
                <div className="bj-row" style={{ gap: 10 }}><span className="bj-dot sage" style={{ marginTop: 5 }} />Your answers and marks stay private</div>
                <div className="bj-row" style={{ gap: 10 }}><span className="bj-dot accent" style={{ marginTop: 5 }} />You can share the result with him after, if you choose</div>
              </div>
            </div>
          </aside>
        </div>
      </main>
    </div>
  );
}

Object.assign(window, {
  WebSignIn, WebStudentJoin, WebNotifications, WebSettings,
  WebHeldBatchDetail, WebProcessNow, WebReceipt,
  WebParentPayer, WebStudentTrialConvert, WebRecommendedPracticeCard,
});
