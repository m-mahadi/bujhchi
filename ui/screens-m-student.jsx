// Bujhchi — Mobile · Student (full set)
// Sign up + join · home · assignments · take · feedback ·
// practice paywall · trial · paper setup · self-practice · library · share · settings.

// ─── Sign up + join batch (Android dark) ───────────────────────────
function MStudentJoin() {
  return (
    <AndroidDevice title={null} large={false} dark>
      <div className="mob dark" style={{ minHeight: "100%", padding: "16px 22px 32px", display: "flex", flexDirection: "column" }}>
        <MLogo size={18} />
        <div style={{ height: 36 }} />

        <MChip tone="ghost" style={{ alignSelf: "flex-start" }}>Joining a batch</MChip>
        <h1 className="mob-serif" style={{ fontSize: 26, fontWeight: 500, lineHeight: 1.15, marginTop: 14, marginBottom: 8 }}>
          Mr. Tahmid invited you.
        </h1>
        <div className="mob-serif" style={{ fontSize: 14, color: "var(--m-ink-2)", lineHeight: 1.5, marginBottom: 24 }}>
          AS Physics · Saturday 4 PM — 38 students.
        </div>

        <div className="mob-card" style={{ padding: 16, background: "var(--m-surface)", borderColor: "var(--m-hairline)", marginBottom: 22 }}>
          <div className="mob-row" style={{ gap: 12, alignItems: "center" }}>
            <MInitials name="Tahmid Hasan" size={44} />
            <div className="mob-col" style={{ gap: 2, flex: 1 }}>
              <span style={{ fontSize: 14, fontWeight: 500 }}>Mr. Tahmid Hasan</span>
              <span style={{ fontSize: 11, color: "var(--m-ink-3)" }}>Saturday 4 PM · CIE 9702</span>
            </div>
            <MChip tone="ghost">Teacher</MChip>
          </div>
        </div>

        <MGroupHeader>Create your account</MGroupHeader>
        <div className="mob-group">
          <div className="mob-row-item">
            <div className="mob-col" style={{ flex: 1, gap: 2 }}>
              <span style={{ fontSize: 11, color: "var(--m-ink-3)" }}>Your name</span>
              <span style={{ fontSize: 15 }}>Nadia Hossain</span>
            </div>
          </div>
          <div className="mob-row-item">
            <div className="mob-col" style={{ flex: 1, gap: 2 }}>
              <span style={{ fontSize: 11, color: "var(--m-ink-3)" }}>Email or phone</span>
              <span style={{ fontSize: 15 }}>nadia.h@example.com</span>
            </div>
          </div>
          <div className="mob-row-item">
            <div className="mob-col" style={{ flex: 1, gap: 2 }}>
              <span style={{ fontSize: 11, color: "var(--m-ink-3)" }}>Password</span>
              <span style={{ fontSize: 15, fontFamily: "var(--m-mono)", letterSpacing: 4 }}>••••••••</span>
            </div>
          </div>
        </div>

        <div style={{ marginTop: 24, padding: 14, background: "var(--m-bg-2)", borderRadius: 10, fontSize: 12, color: "var(--m-ink-3)", lineHeight: 1.5 }}>
          One account lets you join multiple batches and, from Aug 15, practice papers on your own.
        </div>

        <div style={{ flex: 1 }} />

        <MBtn full kind="accent" style={{ background: "var(--m-accent)", color: "var(--m-bg)", borderColor: "var(--m-accent)" }}>
          Create account &amp; join batch
        </MBtn>
        <div style={{ textAlign: "center", marginTop: 14, fontSize: 13, color: "var(--m-ink-2)" }}>
          Have an account? <span style={{ color: "var(--m-accent)", fontWeight: 500 }}>Sign in</span>
        </div>
      </div>
    </AndroidDevice>
  );
}

// ─── Student Home (iOS dark) ────────────────────────────────────────
function MStudentHome() {
  return (
    <IOSDevice title={null} dark>
      <div className="mob dark mob-screen" style={{ paddingBottom: 24 }}>
        <MNav
          title="One assignment due Sunday."
          sub="Tuesday, 19 May"
          leading={<MLogo size={17} />}
          trailing={
            <>
              <MIconBtn>🔔</MIconBtn>
              <MInitials name="Nadia Hossain" size={30} />
            </>
          }
        />

        <div className="mob-col" style={{ padding: "0 16px", gap: 22 }}>
          {/* Active assignment */}
          <div className="mob-card" style={{ padding: 16, gap: 12 }}>
            <div className="mob-row" style={{ gap: 8 }}>
              <MChip tone="ghost">Mr. Tahmid · AS Physics</MChip>
              <MChip tone="accent" style={{ background: "var(--m-accent-soft)", color: "var(--m-accent)" }}>Due in 2 days</MChip>
            </div>
            <h2 className="mob-serif" style={{ fontSize: 18, fontWeight: 500, marginTop: 6 }}>
              Electric circuits — KVL practice
            </h2>
            <div style={{ fontSize: 12, color: "var(--m-ink-3)" }}>5 questions · 40 marks · 0 answered</div>
            <div className="mob-row" style={{ gap: 4, marginTop: 4 }}>
              {[...Array(5)].map((_, i) => (
                <div key={i} style={{ flex: 1, height: 4, borderRadius: 999, background: "var(--m-hairline)" }} />
              ))}
            </div>
            <MBtn full kind="accent" style={{ marginTop: 8, background: "var(--m-accent)", color: "var(--m-bg)", borderColor: "var(--m-accent)" }}>Start →</MBtn>
          </div>

          {/* Feedback ready */}
          <div>
            <MGroupHeader action="View all">Feedback ready</MGroupHeader>
            <div className="mob-col" style={{ gap: 10 }}>
              {[
                { t: "Mechanics — Forces & Motion", m: "31/40", pct: 78, tone: "sage", weak: "1 weak area" },
                { t: "Newton's laws",                m: "18/40", pct: 45, tone: "clay", weak: "2 weak areas" },
              ].map((r, i) => (
                <div key={i} className="mob-card" style={{ padding: 14 }}>
                  <div className="mob-row" style={{ gap: 12 }}>
                    <MMarkBadge value={r.m.split("/")[0]} max={r.m.split("/")[1]} tone={r.tone} size={48} />
                    <div className="mob-col" style={{ flex: 1, gap: 2 }}>
                      <span className="mob-serif" style={{ fontSize: 14, fontWeight: 500 }}>{r.t}</span>
                      <div className="mob-row" style={{ gap: 8, fontSize: 11, color: "var(--m-ink-3)" }}>
                        <span className="mob-num">{r.pct}%</span><span>·</span><span>{r.weak}</span>
                      </div>
                    </div>
                    <span style={{ color: "var(--m-accent)", fontSize: 12, fontWeight: 500 }}>Read</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Practice teaser */}
          <div style={{
            padding: 16, borderRadius: 14, position: "relative",
            background: "linear-gradient(135deg, oklch(0.26 0.04 78), oklch(0.22 0.02 78))",
            border: "1px solid oklch(0.35 0.05 78)",
          }}>
            <MChip tone="ghost" style={{ background: "oklch(0.34 0.05 78)", color: "var(--m-accent)", border: "none" }}>Coming Aug 15</MChip>
            <h3 className="mob-serif" style={{ fontSize: 17, fontWeight: 500, marginTop: 12, lineHeight: 1.3 }}>
              Practice past papers on your own.
            </h3>
            <div className="mob-serif" style={{ fontSize: 12, color: "var(--m-ink-2)", marginTop: 6, lineHeight: 1.45 }}>
              Upload any paper. Get marked instantly per question.
            </div>
            <MBtn kind="accent" size="sm" style={{ marginTop: 14, background: "var(--m-accent)", color: "var(--m-bg)", borderColor: "var(--m-accent)" }}>
              Notify me
            </MBtn>
          </div>

          {/* Your batches */}
          <div>
            <MGroupHeader>Your batches · 3</MGroupHeader>
            <div className="mob-group">
              {[
                { t: "Mr. Tahmid Hasan", b: "AS Physics · Sat 4 PM" },
                { t: "Mr. Tahmid Hasan", b: "Revision Group" },
                { t: "Ms. Rashida Begum", b: "A-Level Maths · Fri" },
              ].map((b, i) => (
                <div key={i} className="mob-row-item">
                  <MInitials name={b.t} size={36} />
                  <div className="mob-col" style={{ flex: 1, gap: 2 }}>
                    <span style={{ fontSize: 14 }}>{b.b}</span>
                    <span style={{ fontSize: 11, color: "var(--m-ink-3)" }}>{b.t}</span>
                  </div>
                  <span style={{ color: "var(--m-ink-4)" }}>›</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div style={{ height: 14 }} />
        <MTabBar tabs={[
          { label: "Home", on: true, icon: "■" },
          { label: "Practice", icon: "P" },
          { label: "Library", icon: "L" },
          { label: "Profile", icon: "·" },
        ]} />
      </div>
    </IOSDevice>
  );
}

// ─── Take assignment (iOS dark, camera-first) ──────────────────────
function MStudentTake() {
  return (
    <IOSDevice title={null} dark>
      <div className="mob dark mob-screen" style={{ paddingBottom: 24 }}>
        <div className="mob-row" style={{ padding: "12px 18px", justifyContent: "space-between", alignItems: "center" }}>
          <MBack label="Exit" />
          <div className="mob-col" style={{ alignItems: "center", gap: 2 }}>
            <span className="mob-mono" style={{ fontSize: 11, color: "var(--m-ink-3)" }}>Q 3 of 5</span>
            <div style={{ width: 80, height: 3, borderRadius: 999, background: "var(--m-hairline)" }}>
              <div style={{ width: "40%", height: "100%", borderRadius: 999, background: "var(--m-accent)" }} />
            </div>
          </div>
          <MIconBtn>···</MIconBtn>
        </div>

        <div className="mob-col" style={{ padding: "0 20px", gap: 20 }}>
          {/* Question */}
          <div className="mob-col" style={{ gap: 8 }}>
            <div className="mob-row" style={{ gap: 6 }}>
              <MChip tone="ghost">Q3 · Moments</MChip>
              <MChip tone="ghost">3 marks</MChip>
            </div>
            <h1 className="mob-serif" style={{ fontSize: 18, fontWeight: 500, lineHeight: 1.4 }}>
              A 6.0 m beam pivots at A. A 40 N force acts perpendicular to the beam at 0.6 m from A.
            </h1>
            <div className="mob-serif" style={{ fontSize: 14, color: "var(--m-ink-2)", lineHeight: 1.5 }}>
              Calculate the moment about A and state its direction.
            </div>
          </div>

          <div className="mob-col" style={{ gap: 10 }}>
            <div className="mob-row" style={{ justifyContent: "space-between" }}>
              <span style={{ fontSize: 11, letterSpacing: 0.12, textTransform: "uppercase", color: "var(--m-ink-3)", fontWeight: 600 }}>Your answer · 1 photo</span>
              <span style={{ fontSize: 11, color: "var(--m-ink-3)" }}>Add up to 4 photos</span>
            </div>

            <MPhoto label="IMG_4128 · page 1" h={220} />

            <div style={{
              padding: 14, borderRadius: 12,
              border: "1.5px dashed var(--m-hairline-strong)",
              background: "var(--m-bg-2)",
              display: "flex", justifyContent: "center", alignItems: "center", gap: 10,
            }}>
              <div style={{ width: 28, height: 28, borderRadius: 999, border: "1.5px solid var(--m-accent)", display: "grid", placeItems: "center", color: "var(--m-accent)", fontSize: 16 }}>+</div>
              <span style={{ fontSize: 13, color: "var(--m-ink-2)" }}>Add another photo</span>
            </div>
          </div>

          {/* Big camera CTA */}
          <div className="mob-row" style={{ gap: 10 }}>
            <MBtn kind="ghost" style={{ flex: 1 }}>Library</MBtn>
            <MBtn kind="accent" style={{ flex: 2, background: "var(--m-accent)", color: "var(--m-bg)", borderColor: "var(--m-accent)" }}>Take photo</MBtn>
          </div>

          <div style={{ padding: "12px 14px", borderRadius: 10, background: "var(--m-bg-2)", fontSize: 11, color: "var(--m-ink-3)", lineHeight: 1.5 }}>
            Photo tips: flat surface, well lit, whole answer including working in frame.
          </div>

          {/* Footer nav */}
          <div className="mob-row" style={{ paddingTop: 14, justifyContent: "space-between", borderTop: "1px solid var(--m-hairline)" }}>
            <MBtn kind="ghost">← Q2</MBtn>
            <MBtn kind="accent" style={{ background: "var(--m-accent)", color: "var(--m-bg)", borderColor: "var(--m-accent)" }}>Save Q3 →</MBtn>
          </div>
        </div>
      </div>
    </IOSDevice>
  );
}

// ─── Submit confirmation modal ─────────────────────────────────────
function MStudentSubmitConfirm() {
  return (
    <IOSDevice title={null} dark>
      <div className="mob dark mob-screen" style={{ position: "relative", height: "100%" }}>
        <div style={{ opacity: 0.3, padding: "12px 16px" }}>
          <h2 className="mob-serif" style={{ fontSize: 22 }}>Mechanics — Forces & Motion</h2>
          <div style={{ fontSize: 12, color: "var(--m-ink-3)" }}>5 of 5 answered</div>
        </div>
        <div style={{ position: "absolute", inset: 0, background: "oklch(0.05 0.005 80 / 0.6)" }} />

        <div style={{
          position: "absolute", bottom: 0, left: 0, right: 0,
          background: "var(--m-surface)",
          borderTopLeftRadius: 24, borderTopRightRadius: 24,
          padding: "10px 0 28px",
        }}>
          <div style={{ width: 36, height: 4, borderRadius: 999, background: "var(--m-hairline-strong)", margin: "0 auto 18px" }} />

          <div className="mob-col" style={{ padding: "0 20px", gap: 16 }}>
            <h2 className="mob-serif" style={{ fontSize: 22, fontWeight: 500, lineHeight: 1.2, textWrap: "pretty" }}>
              Ready to hand this in?
            </h2>
            <div className="mob-serif" style={{ fontSize: 14, color: "var(--m-ink-2)", lineHeight: 1.5 }}>
              You can reopen and edit before the deadline. After that, grading runs.
            </div>

            <div className="mob-card" style={{ padding: 14, gap: 8 }}>
              <div className="mob-row" style={{ justifyContent: "space-between", fontSize: 13 }}>
                <span style={{ color: "var(--m-ink-3)" }}>Questions answered</span>
                <span className="mob-num">5 of 5</span>
              </div>
              <div className="mob-row" style={{ justifyContent: "space-between", fontSize: 13 }}>
                <span style={{ color: "var(--m-ink-3)" }}>Photos uploaded</span>
                <span className="mob-num">8</span>
              </div>
              <div className="mob-row" style={{ justifyContent: "space-between", fontSize: 13 }}>
                <span style={{ color: "var(--m-ink-3)" }}>Deadline</span>
                <span>Sun 25 May · 11:59 PM</span>
              </div>
            </div>

            <div className="mob-row" style={{ gap: 10 }}>
              <MBtn kind="ghost" style={{ flex: 1 }}>Keep editing</MBtn>
              <MBtn kind="accent" style={{ flex: 2, background: "var(--m-accent)", color: "var(--m-bg)", borderColor: "var(--m-accent)" }}>
                Submit assignment
              </MBtn>
            </div>
          </div>
        </div>
      </div>
    </IOSDevice>
  );
}

// ─── Feedback overview ─────────────────────────────────────────────
function MStudentFeedback() {
  return (
    <IOSDevice title={null} dark>
      <div className="mob dark mob-screen" style={{ paddingBottom: 28 }}>
        <div className="mob-row" style={{ padding: "12px 16px", justifyContent: "space-between" }}>
          <MBack label="My work" />
          <MIconBtn>Share</MIconBtn>
        </div>

        <div className="mob-col" style={{ padding: "0 18px", gap: 22 }}>
          <div className="mob-row" style={{ gap: 6 }}>
            <MChip tone="ghost">AS Physics · Mr. Tahmid</MChip>
            <MChip tone="sage">Just released</MChip>
          </div>

          {/* Score */}
          <div className="mob-row" style={{ gap: 18, alignItems: "center", paddingBottom: 22, borderBottom: "1px solid var(--m-hairline)" }}>
            <MRing value={31} max={40} size={96} thickness={6} tone="sage"
              label={<><span style={{ fontSize: 24 }}>31</span><span style={{ fontSize: 12, color: "var(--m-ink-3)" }}>/40</span></>} />
            <div className="mob-col" style={{ flex: 1, gap: 4 }}>
              <h1 className="mob-serif" style={{ fontSize: 20, fontWeight: 500 }}>Mechanics</h1>
              <span style={{ fontSize: 12, color: "var(--m-ink-3)" }}>78% · Strong</span>
            </div>
          </div>

          <div className="mob-serif" style={{ fontSize: 15, color: "var(--m-ink-2)", lineHeight: 1.55, textWrap: "pretty" }}>
            Strong work overall. You got the methods right on every question. The marks you lost were on final-answer details — units, mostly.
          </div>

          {/* Per question */}
          <div>
            <MGroupHeader>By question · 5 of 5</MGroupHeader>
            <div className="mob-group">
              {[
                { n: "Q1", t: "Kinematics",      m: "6/6", tone: "sage" },
                { n: "Q2", t: "Newton's laws",   m: "8/8", tone: "sage" },
                { n: "Q3", t: "Moments",         m: "5/9", tone: "clay" },
                { n: "Q4", t: "Work · Energy",   m: "7/9", tone: "straw" },
                { n: "Q5", t: "Momentum",        m: "5/8", tone: "straw" },
              ].map((q, i) => (
                <div key={i} className="mob-row-item">
                  <span className="mob-mono" style={{ fontSize: 12, color: "var(--m-ink-3)", minWidth: 28 }}>{q.n}</span>
                  <span style={{ flex: 1, fontSize: 14 }}>{q.t}</span>
                  <span className="mob-serif mob-num" style={{ fontSize: 13, color: `var(--m-${q.tone})` }}>{q.m}</span>
                  <span style={{ color: "var(--m-ink-4)" }}>›</span>
                </div>
              ))}
            </div>
          </div>

          {/* Improvement focus */}
          <div style={{ padding: 16, borderRadius: 12, background: "oklch(0.30 0.06 78 / 0.3)", borderLeft: "2px solid var(--m-accent)" }}>
            <div style={{ fontSize: 10, letterSpacing: 0.14, textTransform: "uppercase", color: "var(--m-accent)", fontWeight: 600, marginBottom: 4 }}>What to fix next</div>
            <div className="mob-serif" style={{ fontSize: 14, color: "var(--m-ink)", lineHeight: 1.5 }}>
              Always include the unit on final answers. This came up twice — fix it for free marks next time.
            </div>
          </div>
        </div>
      </div>
    </IOSDevice>
  );
}

// ─── Per-question feedback detail ──────────────────────────────────
function MStudentFeedbackQ() {
  return (
    <IOSDevice title={null} dark>
      <div className="mob dark mob-screen" style={{ paddingBottom: 24 }}>
        <div className="mob-row" style={{ padding: "12px 16px", justifyContent: "space-between" }}>
          <MBack label="Feedback" />
          <div className="mob-row" style={{ gap: 6 }}>
            <MIconBtn>‹ Q2</MIconBtn>
            <span style={{ color: "var(--m-ink-3)" }}>·</span>
            <MIconBtn>Q4 ›</MIconBtn>
          </div>
        </div>

        <div className="mob-col" style={{ padding: "0 18px", gap: 18 }}>
          <div className="mob-col" style={{ gap: 8 }}>
            <div className="mob-row" style={{ gap: 6 }}>
              <MChip tone="ghost">Q3 · Moments</MChip>
              <MChip tone="clay">2 marks lost</MChip>
            </div>
            <h1 className="mob-serif" style={{ fontSize: 18, fontWeight: 500, lineHeight: 1.4 }}>
              Calculate the moment about pivot A.
            </h1>
          </div>

          <div className="mob-row" style={{ gap: 14, alignItems: "center" }}>
            <MMarkBadge value={2} max={3} tone="clay" size={56} />
            <div className="mob-col" style={{ flex: 1, gap: 2 }}>
              <span className="mob-serif" style={{ fontSize: 15, fontWeight: 500 }}>2 of 3 marks</span>
              <span style={{ fontSize: 12, color: "var(--m-ink-3)" }}>Method right · final unit missing</span>
            </div>
          </div>

          <MPhoto label="Your answer" h={220} />

          <div className="mob-col" style={{ gap: 8 }}>
            <span style={{ fontSize: 11, letterSpacing: 0.12, textTransform: "uppercase", color: "var(--m-ink-3)", fontWeight: 600 }}>How marks were awarded</span>
            {[
              { l: "Identifies pivot and perpendicular distance", m: "1/1", tone: "sage" },
              { l: "Calculates F × d correctly", m: "1/1", tone: "sage" },
              { l: "Final answer with unit (N m)", m: "0/1", tone: "clay", note: "You wrote 24, missing the unit." },
            ].map((r, i) => (
              <div key={i} className="mob-row" style={{ gap: 10, padding: "10px 12px", border: "1px solid var(--m-hairline)", borderRadius: 10 }}>
                <span className={`mob-dot ${r.tone}`} style={{ marginTop: 5 }} />
                <div className="mob-col" style={{ flex: 1, gap: 2 }}>
                  <span style={{ fontSize: 13, color: "var(--m-ink-2)" }}>{r.l}</span>
                  {r.note && <span style={{ fontSize: 11, color: "var(--m-clay)" }}>{r.note}</span>}
                </div>
                <span className="mob-serif mob-num" style={{ fontSize: 13, color: r.tone === "clay" ? "var(--m-clay)" : "var(--m-sage)" }}>{r.m}</span>
              </div>
            ))}
          </div>

          <div style={{ padding: 14, borderRadius: 12, background: "oklch(0.30 0.06 78 / 0.3)", borderLeft: "2px solid var(--m-accent)" }}>
            <div style={{ fontSize: 10, letterSpacing: 0.14, textTransform: "uppercase", color: "var(--m-accent)", fontWeight: 600, marginBottom: 6 }}>Where you can improve</div>
            <div className="mob-serif" style={{ fontSize: 13, color: "var(--m-ink)", lineHeight: 1.55 }}>
              Your method and calculation are correct — moment about A is 24. The mark scheme requires the unit (N m).
            </div>
          </div>
        </div>
      </div>
    </IOSDevice>
  );
}

// ─── Practice paywall (iOS) ────────────────────────────────────────
function MStudentPracticeShop() {
  const [pick, setPick] = React.useState(1);
  const packs = [
    { papers: 3,  price: 399, per: 133, label: "Starter" },
    { papers: 5,  price: 599, per: 120, label: "Most popular", popular: true },
    { papers: 10, price: 999, per: 100, label: "Best value" },
  ];
  return (
    <IOSDevice title={null} dark>
      <div className="mob dark mob-screen" style={{ paddingBottom: 32 }}>
        <div className="mob-row" style={{ padding: "12px 16px", justifyContent: "space-between" }}>
          <MBack label="" />
          <MIconBtn>?</MIconBtn>
        </div>

        <div className="mob-col" style={{ padding: "0 20px", gap: 18 }}>
          <MChip tone="ghost" style={{ alignSelf: "flex-start" }}>Practice papers</MChip>
          <h1 className="mob-serif" style={{ fontSize: 28, fontWeight: 500, lineHeight: 1.15 }}>
            Upload a paper. Get marked instantly.
          </h1>
          <div className="mob-serif" style={{ fontSize: 14, color: "var(--m-ink-2)", lineHeight: 1.55 }}>
            One paper = one unlock. Once unlocked it's yours forever for revision.
          </div>

          <div className="mob-col" style={{ gap: 10, marginTop: 6 }}>
            {packs.map((p, i) => (
              <button key={i} onClick={() => setPick(i)} style={{
                padding: 16, textAlign: "left",
                background: pick === i ? "var(--m-surface)" : "var(--m-bg-2)",
                border: pick === i ? "1.5px solid var(--m-accent)" : "1px solid var(--m-hairline)",
                borderRadius: 14, cursor: "pointer", position: "relative",
                color: "inherit", fontFamily: "inherit",
              }}>
                {p.popular && <div style={{ position: "absolute", top: -8, left: 16, padding: "2px 8px", background: "var(--m-accent)", color: "var(--m-bg)", borderRadius: 999, fontSize: 9, letterSpacing: 0.08, textTransform: "uppercase", fontWeight: 700 }}>{p.label}</div>}
                <div className="mob-row" style={{ alignItems: "baseline", justifyContent: "space-between" }}>
                  <div className="mob-col" style={{ gap: 2 }}>
                    <span className="mob-serif mob-num" style={{ fontSize: 22, fontWeight: 500 }}>{p.papers} papers</span>
                    <span className="mob-mono" style={{ fontSize: 11, color: "var(--m-ink-3)" }}>৳ {p.per} / paper</span>
                  </div>
                  <span className="mob-serif mob-num" style={{ fontSize: 22, color: "var(--m-accent)" }}>৳ {p.price}</span>
                </div>
              </button>
            ))}
          </div>

          <div className="mob-card" style={{ padding: 14, gap: 8, background: "var(--m-bg-2)" }}>
            <div className="mob-row" style={{ gap: 10 }}>
              <span className="mob-dot accent" style={{ marginTop: 6 }} />
              <div className="mob-col" style={{ flex: 1, gap: 2 }}>
                <span style={{ fontSize: 13, fontWeight: 500 }}>Try it free — first 2 questions</span>
                <span style={{ fontSize: 11, color: "var(--m-ink-3)", lineHeight: 1.5 }}>Upload any paper. One free trial per account.</span>
              </div>
              <span style={{ fontSize: 12, color: "var(--m-accent)", fontWeight: 500 }}>Start</span>
            </div>
          </div>

          <MBtn full kind="accent" style={{ background: "var(--m-accent)", color: "var(--m-bg)", borderColor: "var(--m-accent)" }}>
            Buy 5 papers · ৳ 599
          </MBtn>
          <MBtn full kind="ghost">Send to a parent to pay</MBtn>

          <div style={{ fontSize: 11, color: "var(--m-ink-3)", textAlign: "center", lineHeight: 1.5 }}>
            Unused papers expire 30 days after purchase. Started papers are yours forever.
          </div>
        </div>
      </div>
    </IOSDevice>
  );
}

// ─── Free trial → paid conversion ──────────────────────────────────
function MStudentTrialConvert() {
  return (
    <IOSDevice title={null} dark>
      <div className="mob dark mob-screen" style={{ position: "relative", height: "100%" }}>
        <div style={{ opacity: 0.3, padding: "12px 18px" }}>
          <h2 className="mob-serif" style={{ fontSize: 20 }}>9702/22 · trial paper</h2>
          <div style={{ fontSize: 12, color: "var(--m-ink-3)" }}>Q2 graded · Q3 ready</div>
        </div>
        <div style={{ position: "absolute", inset: 0, background: "oklch(0.05 0.005 80 / 0.65)" }} />

        <div style={{
          position: "absolute", bottom: 0, left: 0, right: 0,
          background: "var(--m-surface)",
          borderTopLeftRadius: 24, borderTopRightRadius: 24,
          padding: "10px 0 28px",
        }}>
          <div style={{ width: 36, height: 4, borderRadius: 999, background: "var(--m-hairline-strong)", margin: "0 auto 18px" }} />

          <div className="mob-col" style={{ padding: "0 22px", gap: 18 }}>
            <MChip tone="ghost" style={{ alignSelf: "flex-start" }}>Free trial used</MChip>
            <h2 className="mob-serif" style={{ fontSize: 24, fontWeight: 500, lineHeight: 1.2 }}>
              Keep going on this paper?
            </h2>
            <div className="mob-serif" style={{ fontSize: 14, color: "var(--m-ink-2)", lineHeight: 1.5 }}>
              You've finished the 2 free questions. To continue from Q3 on this paper, buy a pack — we'll convert this trial into a paid unlock so you don't lose your work.
            </div>

            <div className="mob-card" style={{ padding: 14, background: "var(--m-bg-2)", borderColor: "var(--m-hairline)" }}>
              <div className="mob-row" style={{ gap: 10 }}>
                <span className="mob-dot sage" style={{ marginTop: 6 }} />
                <div className="mob-col" style={{ flex: 1, gap: 2 }}>
                  <span style={{ fontSize: 13, fontWeight: 500 }}>If you continue this paper</span>
                  <span style={{ fontSize: 11, color: "var(--m-ink-3)", lineHeight: 1.5 }}>This trial converts to a paid unlock. 1 of 5 papers used.</span>
                </div>
              </div>
            </div>

            <div className="mob-row" style={{ gap: 10 }}>
              <MBtn kind="ghost" style={{ flex: 1 }}>See packs</MBtn>
              <MBtn kind="accent" style={{ flex: 2, background: "var(--m-accent)", color: "var(--m-bg)", borderColor: "var(--m-accent)" }}>
                Buy 5 · ৳ 599
              </MBtn>
            </div>

            <div style={{ fontSize: 11, color: "var(--m-ink-3)", textAlign: "center" }}>
              Or start a different paper instead — trial stays in history.
            </div>
          </div>
        </div>
      </div>
    </IOSDevice>
  );
}

// ─── BYO paper setup (Android dark) ────────────────────────────────
function MStudentPaperSetup() {
  return (
    <AndroidDevice title="New paper" large={false} dark>
      <div className="mob dark" style={{ minHeight: "100%", padding: "8px 16px 100px" }}>
        <h1 className="mob-serif" style={{ fontSize: 24, fontWeight: 500, marginBottom: 6 }}>Set up a paper</h1>
        <div className="mob-serif" style={{ fontSize: 13, color: "var(--m-ink-2)", lineHeight: 1.5, marginBottom: 22 }}>
          Upload the question paper and the matching mark scheme.
        </div>

        <div className="mob-col" style={{ gap: 14 }}>
          <div className="mob-card" style={{ padding: 16 }}>
            <div className="mob-row" style={{ justifyContent: "space-between", marginBottom: 10 }}>
              <span style={{ fontSize: 12, fontWeight: 500 }}>Question paper</span>
              <MChip tone="sage">Uploaded</MChip>
            </div>
            <div className="mob-row" style={{ gap: 12 }}>
              <div style={{ width: 40, height: 52, borderRadius: 4, background: "var(--m-bg-2)", border: "1px solid var(--m-hairline)", display: "grid", placeItems: "center", fontFamily: "var(--m-mono)", fontSize: 10, color: "var(--m-ink-3)" }}>QP</div>
              <div className="mob-col" style={{ gap: 2, flex: 1 }}>
                <span style={{ fontSize: 13 }}>9702-qp-on23.pdf</span>
                <span className="mob-mono" style={{ fontSize: 11, color: "var(--m-ink-3)" }}>1.9 MB · 12 pages</span>
              </div>
            </div>
          </div>

          <div style={{
            padding: 22, borderRadius: 14,
            border: "1.5px dashed var(--m-hairline-strong)",
            background: "var(--m-bg-2)",
            minHeight: 130,
          }}>
            <div className="mob-col" style={{ alignItems: "center", gap: 10 }}>
              <div style={{ width: 40, height: 40, borderRadius: 999, border: "1.5px solid var(--m-accent)", display: "grid", placeItems: "center", color: "var(--m-accent)", fontSize: 20 }}>↑</div>
              <span style={{ fontSize: 13, color: "var(--m-ink-2)" }}>Drop your mark scheme</span>
              <span style={{ fontSize: 11, color: "var(--m-ink-3)" }}>PDF · or <span style={{ color: "var(--m-accent)" }}>browse</span></span>
            </div>
          </div>
        </div>

        <div style={{ height: 24 }} />

        <MGroupHeader>Tag this paper (optional)</MGroupHeader>
        <div className="mob-group">
          <MListRow label="Board" trailing={<span style={{ fontSize: 13, color: "var(--m-ink-2)" }}>CIE</span>} />
          <MListRow label="Subject" trailing={<span style={{ fontSize: 13, color: "var(--m-ink-2)" }}>Physics 9702</span>} />
          <MListRow label="Paper" trailing={<span style={{ fontSize: 13, color: "var(--m-ink-2)" }}>P2 · Oct/Nov 2023</span>} />
        </div>

        <div className="mob-card" style={{ padding: 14, marginTop: 22, background: "var(--m-bg-2)" }}>
          <div className="mob-row" style={{ gap: 10 }}>
            <span className="mob-dot accent" style={{ marginTop: 6 }} />
            <div className="mob-col" style={{ flex: 1, gap: 2 }}>
              <span style={{ fontSize: 13, fontWeight: 500 }}>1 paper unlock when setup succeeds.</span>
              <span style={{ fontSize: 11, color: "var(--m-ink-3)" }}>You have 5 · after this: 4 left.</span>
            </div>
          </div>
        </div>

        <div style={{
          position: "absolute", left: 0, right: 0, bottom: 24,
          padding: "12px 16px",
          background: "var(--m-surface)", borderTop: "1px solid var(--m-hairline)",
          display: "flex", gap: 10,
        }}>
          <MBtn kind="ghost" style={{ flex: 1 }}>Cancel</MBtn>
          <MBtn kind="accent" style={{ flex: 2, background: "var(--m-accent)", color: "var(--m-bg)", borderColor: "var(--m-accent)" }}>
            Set up · use 1 unlock
          </MBtn>
        </div>
      </div>
    </AndroidDevice>
  );
}

// ─── Self-practice instant feedback (iOS dark) ─────────────────────
function MStudentSelfPractice() {
  return (
    <IOSDevice title={null} dark>
      <div className="mob dark mob-screen" style={{ paddingBottom: 28 }}>
        <div className="mob-row" style={{ padding: "12px 16px", justifyContent: "space-between" }}>
          <MBack label="Q list" />
          <div className="mob-col" style={{ alignItems: "center", gap: 2 }}>
            <span className="mob-mono" style={{ fontSize: 11, color: "var(--m-ink-3)" }}>Q 3 of 8</span>
          </div>
          <MIconBtn>Pause</MIconBtn>
        </div>

        <div className="mob-col" style={{ padding: "0 18px", gap: 18 }}>
          <div className="mob-row" style={{ gap: 8 }}>
            <MChip tone="ghost">9702/22 · ON 2023</MChip>
            <MChip tone="sage">Just marked</MChip>
          </div>

          <div className="mob-row" style={{ gap: 16, alignItems: "center", paddingBottom: 18, borderBottom: "1px solid var(--m-hairline)" }}>
            <MMarkBadge value={2} max={3} tone="straw" size={64} />
            <div className="mob-col" style={{ flex: 1, gap: 4 }}>
              <h1 className="mob-serif" style={{ fontSize: 20, fontWeight: 500, lineHeight: 1.2 }}>Almost full marks.</h1>
              <span style={{ fontSize: 12, color: "var(--m-ink-2)" }}>Method right · final unit missing</span>
            </div>
          </div>

          <MPhoto label="Your answer · IMG_4128" h={180} />

          <div className="mob-col" style={{ gap: 8 }}>
            <span style={{ fontSize: 11, letterSpacing: 0.12, textTransform: "uppercase", color: "var(--m-ink-3)", fontWeight: 600 }}>Subparts</span>
            {[
              { l: "Identifies pivot",          m: "1/1", tone: "sage" },
              { l: "F × d correctly",            m: "1/1", tone: "sage" },
              { l: "Final answer with unit",    m: "0/1", tone: "clay" },
            ].map((r, i) => (
              <div key={i} className="mob-row" style={{ gap: 10, padding: "10px 12px", border: "1px solid var(--m-hairline)", borderRadius: 10 }}>
                <span className={`mob-dot ${r.tone}`} style={{ marginTop: 5 }} />
                <span style={{ flex: 1, fontSize: 13, color: "var(--m-ink-2)" }}>{r.l}</span>
                <span className="mob-serif mob-num" style={{ fontSize: 13, color: r.tone === "clay" ? "var(--m-clay)" : "var(--m-sage)" }}>{r.m}</span>
              </div>
            ))}
          </div>

          <div style={{ padding: 14, borderRadius: 12, background: "oklch(0.30 0.06 78 / 0.3)", borderLeft: "2px solid var(--m-accent)" }}>
            <div style={{ fontSize: 10, letterSpacing: 0.14, textTransform: "uppercase", color: "var(--m-accent)", fontWeight: 600, marginBottom: 4 }}>Examiner expects</div>
            <div className="mob-serif" style={{ fontSize: 13, color: "var(--m-ink)", lineHeight: 1.5 }}>
              Moment = F × d = 40 × 0.6 = <strong>24 N m</strong>. The unit is always required for moments and forces.
            </div>
          </div>

          <div className="mob-row" style={{ gap: 10 }}>
            <MBtn kind="ghost" style={{ flex: 1 }}>Re-read Q3</MBtn>
            <MBtn kind="accent" style={{ flex: 2, background: "var(--m-accent)", color: "var(--m-bg)", borderColor: "var(--m-accent)" }}>
              Continue to Q4 →
            </MBtn>
          </div>
        </div>
      </div>
    </IOSDevice>
  );
}

// ─── Revision library ──────────────────────────────────────────────
function MStudentLibrary() {
  return (
    <IOSDevice title={null} dark>
      <div className="mob dark mob-screen" style={{ paddingBottom: 24 }}>
        <MNav
          title="Library"
          sub="7 unlocked papers · 4 left in pack"
          leading={<MIconBtn>‹</MIconBtn>}
          trailing={<MIconBtn>Buy</MIconBtn>}
        />

        <div className="mob-col" style={{ padding: "0 16px", gap: 16 }}>
          <MSeg options={["All", "Physics", "Maths"]} value="All" />

          <div>
            <MGroupHeader>Physics · 4</MGroupHeader>
            <div className="mob-col" style={{ gap: 10 }}>
              {[
                { ref: "9702/22 · ON 2023", state: "Completed",     marks: "42/60", pct: 70, when: "Yesterday",  tone: "sage" },
                { ref: "9702/21 · MJ 2023", state: "3 of 5 · in progress", marks: "18/40", pct: 45, when: "3d ago",     tone: "straw" },
                { ref: "9702/22 · MJ 2022", state: "Completed",     marks: "48/60", pct: 80, when: "Last week",  tone: "sage" },
                { ref: "9702/21 · ON 2022", state: "Trial · grace", marks: null,    pct: null, when: "Apr 12",     tone: "ghost", trial: true },
              ].map((p, i) => (
                <div key={i} className="mob-card" style={{ padding: 14 }}>
                  <div className="mob-row" style={{ justifyContent: "space-between", marginBottom: 8 }}>
                    <span className="mob-mono" style={{ fontSize: 11, color: "var(--m-ink-3)" }}>{p.ref}</span>
                    {p.trial && <MChip tone="ghost">Trial</MChip>}
                  </div>
                  <div className="mob-row" style={{ gap: 14, alignItems: "center" }}>
                    {p.marks ? (
                      <MMarkBadge value={p.marks.split("/")[0]} max={p.marks.split("/")[1]} tone={p.tone} size={48} />
                    ) : (
                      <div style={{ width: 48, height: 60, borderRadius: 4, background: "var(--m-bg-2)", border: "1px solid var(--m-hairline)", display: "grid", placeItems: "center", fontFamily: "var(--m-mono)", fontSize: 10, color: "var(--m-ink-3)" }}>QP</div>
                    )}
                    <div className="mob-col" style={{ flex: 1, gap: 2 }}>
                      <span style={{ fontSize: 13, color: "var(--m-ink-2)" }}>{p.state}</span>
                      <span style={{ fontSize: 11, color: "var(--m-ink-3)" }}>{p.when}</span>
                    </div>
                    <span style={{ fontSize: 12, color: "var(--m-accent)", fontWeight: 500 }}>{p.state === "Completed" ? "Review" : "Open"} ›</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div>
            <MGroupHeader>Maths · 2</MGroupHeader>
            <div className="mob-col" style={{ gap: 10 }}>
              {[
                { ref: "9709/12 · ON 2023", state: "Completed", marks: "63/75", pct: 84, when: "Last week", tone: "sage" },
                { ref: "9709/11 · ON 2023", state: "5 of 10 · in progress", marks: "22/50", pct: 44, when: "Apr 28", tone: "straw" },
              ].map((p, i) => (
                <div key={i} className="mob-card" style={{ padding: 14 }}>
                  <div className="mob-row" style={{ gap: 14, alignItems: "center" }}>
                    <MMarkBadge value={p.marks.split("/")[0]} max={p.marks.split("/")[1]} tone={p.tone} size={48} />
                    <div className="mob-col" style={{ flex: 1, gap: 2 }}>
                      <span className="mob-mono" style={{ fontSize: 11, color: "var(--m-ink-3)" }}>{p.ref}</span>
                      <span style={{ fontSize: 13 }}>{p.state}</span>
                    </div>
                    <span style={{ fontSize: 12, color: "var(--m-accent)", fontWeight: 500 }}>›</span>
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

// ─── Share result with teacher ─────────────────────────────────────
function MStudentShare() {
  return (
    <IOSDevice title={null} dark>
      <div className="mob dark mob-screen" style={{ position: "relative", height: "100%" }}>
        <div style={{ opacity: 0.3, padding: "12px 16px" }}>
          <h2 className="mob-serif" style={{ fontSize: 22 }}>9702/22 · ON 2023</h2>
          <div style={{ fontSize: 12, color: "var(--m-ink-3)" }}>42/60 · 70%</div>
        </div>
        <div style={{ position: "absolute", inset: 0, background: "oklch(0.05 0.005 80 / 0.65)" }} />

        <div style={{
          position: "absolute", bottom: 0, left: 0, right: 0,
          background: "var(--m-surface)",
          borderTopLeftRadius: 24, borderTopRightRadius: 24,
          padding: "10px 0 28px",
        }}>
          <div style={{ width: 36, height: 4, borderRadius: 999, background: "var(--m-hairline-strong)", margin: "0 auto 18px" }} />

          <div className="mob-col" style={{ padding: "0 22px", gap: 16 }}>
            <MChip tone="ghost" style={{ alignSelf: "flex-start" }}>Optional · private by default</MChip>
            <h2 className="mob-serif" style={{ fontSize: 22, fontWeight: 500, lineHeight: 1.25 }}>
              Share this result with a teacher?
            </h2>
            <div className="mob-serif" style={{ fontSize: 14, color: "var(--m-ink-2)", lineHeight: 1.5 }}>
              Your self-practice is private. You can share this one paper with one of your teachers, and revoke later.
            </div>

            <div className="mob-col" style={{ gap: 8 }}>
              {[
                { t: "Mr. Tahmid Hasan", b: "AS Physics · Sat 4 PM", on: true },
                { t: "Mr. Tahmid Hasan", b: "Revision Group",         on: false },
                { t: "Ms. Rashida Begum", b: "A-Level Maths · Fri",   on: false },
              ].map((s, i) => (
                <div key={i} className="mob-row" style={{
                  padding: "10px 12px", gap: 12, borderRadius: 10,
                  background: s.on ? "oklch(0.30 0.06 78 / 0.3)" : "var(--m-bg-2)",
                  border: s.on ? "1.5px solid var(--m-accent)" : "1px solid var(--m-hairline)",
                }}>
                  <MInitials name={s.t} size={32} />
                  <div className="mob-col" style={{ flex: 1, gap: 2 }}>
                    <span style={{ fontSize: 13, fontWeight: 500 }}>{s.t}</span>
                    <span style={{ fontSize: 11, color: "var(--m-ink-3)" }}>{s.b}</span>
                  </div>
                  <div style={{
                    width: 18, height: 18, borderRadius: 999,
                    background: s.on ? "var(--m-accent)" : "transparent",
                    border: "1.5px solid " + (s.on ? "var(--m-accent)" : "var(--m-hairline-strong)"),
                    color: s.on ? "var(--m-bg)" : "transparent",
                    display: "grid", placeItems: "center", fontSize: 10, fontWeight: 600,
                  }}>✓</div>
                </div>
              ))}
            </div>

            <div className="mob-row" style={{ gap: 10, marginTop: 4 }}>
              <MBtn kind="ghost" style={{ flex: 1 }}>Keep private</MBtn>
              <MBtn kind="accent" style={{ flex: 2, background: "var(--m-accent)", color: "var(--m-bg)", borderColor: "var(--m-accent)" }}>
                Share with Mr. Tahmid
              </MBtn>
            </div>
          </div>
        </div>
      </div>
    </IOSDevice>
  );
}

// ─── Notifications ─────────────────────────────────────────────────
function MStudentNotifications() {
  return (
    <IOSDevice title={null} dark>
      <div className="mob dark mob-screen" style={{ paddingBottom: 24 }}>
        <MNav
          title="Notifications"
          sub="2 unread"
          leading={<MBack label="Home" />}
        />

        <div className="mob-col" style={{ padding: "0 16px", gap: 14 }}>
          <div className="mob-group">
            {[
              { t: "Feedback ready · Mechanics", s: "31/40 · 78% · 1 weak area", when: "2h", unread: true, tone: "sage" },
              { t: "New assignment from Mr. Tahmid", s: "Electric circuits — KVL · due Sun", when: "Yesterday", unread: true, tone: "accent" },
              { t: "Practice paper recommended", s: "9702/22 · ON 2023 · pay with your pack", when: "2d", unread: false, tone: "ghost" },
              { t: "Newton's laws feedback", s: "18/40 · 45% · 2 weak areas", when: "Last week", unread: false, tone: "clay" },
            ].map((n, i) => (
              <div key={i} className="mob-row-item" style={{ alignItems: "flex-start" }}>
                <div style={{
                  width: 36, height: 36, borderRadius: 10,
                  background: n.tone === "ghost" ? "var(--m-surface-2)" : `var(--m-${n.tone}-soft)`,
                  display: "grid", placeItems: "center",
                  fontSize: 16, color: n.tone === "ghost" ? "var(--m-ink-3)" : `var(--m-${n.tone})`,
                }}>
                  {i === 0 ? "✓" : i === 1 ? "◇" : i === 2 ? "★" : "○"}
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
function MStudentSettings() {
  return (
    <IOSDevice title={null} dark>
      <div className="mob dark mob-screen" style={{ paddingBottom: 24 }}>
        <MNav
          title="Settings"
          leading={<MBack label="Home" />}
        />

        <div className="mob-col" style={{ padding: "0 16px", gap: 22 }}>
          <div className="mob-card" style={{ padding: 16 }}>
            <div className="mob-row" style={{ gap: 14 }}>
              <MInitials name="Nadia Hossain" size={52} />
              <div className="mob-col" style={{ gap: 2, flex: 1 }}>
                <span className="mob-serif" style={{ fontSize: 17, fontWeight: 500 }}>Nadia Hossain</span>
                <span style={{ fontSize: 12, color: "var(--m-ink-3)" }}>nadia.h@example.com</span>
              </div>
              <span style={{ fontSize: 12, color: "var(--m-accent)", fontWeight: 500 }}>Edit</span>
            </div>
          </div>

          <div>
            <MGroupHeader>Practice & pack</MGroupHeader>
            <div className="mob-group">
              <MListRow label="My paper pack" sub="4 papers · expires 19 Jun" trailing={<span className="mob-serif mob-num" style={{ fontSize: 14, color: "var(--m-accent)" }}>4</span>} />
              <MListRow label="Buy more papers" />
              <MListRow label="Receipts & history" />
            </div>
          </div>

          <div>
            <MGroupHeader>Batches</MGroupHeader>
            <div className="mob-group">
              <MListRow label="AS Physics · Mr. Tahmid" sub="Saturday 4 PM" />
              <MListRow label="Revision Group · Mr. Tahmid" />
              <MListRow label="A-Level Maths · Ms. Rashida" />
              <MListRow label="Join another batch" trailing={<span style={{ fontSize: 12, color: "var(--m-accent)", fontWeight: 500 }}>+</span>} chevron={false} />
            </div>
          </div>

          <div>
            <MGroupHeader>Sharing</MGroupHeader>
            <div className="mob-group">
              <MListRow label="Shared self-practice results" sub="2 shared with Mr. Tahmid" />
              <MListRow label="Default sharing" sub="Ask each time" />
            </div>
          </div>

          <div>
            <MGroupHeader>Account</MGroupHeader>
            <div className="mob-group">
              <MListRow label="Notifications" sub="In-app only" />
              <MListRow label="Privacy" />
              <MListRow label="Change password" />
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
  MStudentJoin, MStudentHome, MStudentTake, MStudentSubmitConfirm,
  MStudentFeedback, MStudentFeedbackQ,
  MStudentPracticeShop, MStudentTrialConvert, MStudentPaperSetup,
  MStudentSelfPractice, MStudentLibrary, MStudentShare,
  MStudentNotifications, MStudentSettings,
});
