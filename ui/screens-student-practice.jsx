// Bujhchi — Student self-practice (August 15 launch)
// Paper packs, BYO practice, instant feedback, revision library, share.

// ── Practice Papers — paywall / pack shop ────────────────────────
function StudentWebPracticeShop() {
  const [pick, setPick] = React.useState(1);
  const packs = [
    { papers: 3,  price: 399, per: 133, label: "Starter pack" },
    { papers: 5,  price: 599, per: 120, label: "Most popular", popular: true },
    { papers: 10, price: 999, per: 100, label: "Best value" },
  ];
  return (
    <div className="bj bj-dark" style={{ width: 1320, height: 980, display: "flex", flexDirection: "column" }}>
      <StudentTopBar />
      <main style={{ flex: 1, padding: "36px 64px", overflow: "hidden" }}>
        <div className="bj-row" style={{ justifyContent: "space-between", marginBottom: 28 }}>
          <Crumbs items={["Practice papers"]} />
          <Pill tone="ghost">Available Aug 15</Pill>
        </div>

        <div className="bj-col" style={{ gap: 10, marginBottom: 36, maxWidth: 720 }}>
          <span style={{ fontSize: 11, letterSpacing: 0.14, textTransform: "uppercase", color: "var(--ink-3)", fontWeight: 500 }}>
            Practice on your own
          </span>
          <h1 className="bj-serif" style={{ fontSize: 38, fontWeight: 400, letterSpacing: -0.01, lineHeight: 1.15 }}>
            Upload a past paper. Get marked instantly, question by question.
          </h1>
          <div className="bj-serif" style={{ fontSize: 16, color: "var(--ink-2)", lineHeight: 1.55, textWrap: "pretty" }}>
            One paper = one unlock. Once unlocked, the paper is yours forever — revisit your answers and feedback whenever you want.
          </div>
        </div>

        {/* Pack picker */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 16, marginBottom: 36 }}>
          {packs.map((p, i) => (
            <button key={i} onClick={() => setPick(i)} style={{
              padding: 28, textAlign: "left",
              background: pick === i ? "var(--surface)" : "var(--bg-2)",
              border: pick === i ? "1.5px solid var(--accent)" : "1px solid var(--hairline)",
              borderRadius: 14, cursor: "pointer", position: "relative",
              color: "inherit", fontFamily: "inherit",
            }}>
              {p.popular && <div style={{ position: "absolute", top: -10, left: 24, padding: "4px 10px", background: "var(--accent)", color: "var(--bg)", borderRadius: 999, fontSize: 10, letterSpacing: 0.08, textTransform: "uppercase", fontWeight: 600 }}>{p.label}</div>}
              <div style={{ fontSize: 11, letterSpacing: 0.12, textTransform: "uppercase", color: "var(--ink-3)", fontWeight: 500, marginBottom: 8 }}>{p.papers}-paper pack</div>
              <div className="bj-row" style={{ alignItems: "baseline", gap: 8, marginBottom: 14 }}>
                <span className="bj-serif bj-num" style={{ fontSize: 44, color: "var(--ink)", fontWeight: 400, lineHeight: 1 }}>৳{p.price}</span>
              </div>
              <div className="bj-row" style={{ justifyContent: "space-between", paddingTop: 14, borderTop: "1px solid var(--hairline)" }}>
                <span style={{ fontSize: 12, color: "var(--ink-3)" }}>Per paper</span>
                <span className="bj-mono bj-num" style={{ fontSize: 12, color: "var(--ink-2)" }}>৳ {p.per}</span>
              </div>
              <div className="bj-col" style={{ gap: 6, marginTop: 16, fontSize: 12, color: "var(--ink-2)", lineHeight: 1.5 }}>
                <div className="bj-row" style={{ gap: 8 }}><span className="bj-dot sage" /><span>Bring your own QP &amp; MS</span></div>
                <div className="bj-row" style={{ gap: 8 }}><span className="bj-dot sage" /><span>Instant per-question marking</span></div>
                <div className="bj-row" style={{ gap: 8 }}><span className="bj-dot sage" /><span>Keep papers for revision</span></div>
              </div>
            </button>
          ))}
        </div>

        <div className="bj-row" style={{ gap: 18, alignItems: "center", padding: "16px 18px", border: "1px solid var(--hairline)", borderRadius: 10, marginBottom: 26, background: "var(--bg-2)" }}>
          <div style={{ width: 8, height: 8, borderRadius: 999, background: "var(--accent)" }} />
          <div className="bj-col" style={{ flex: 1, gap: 2 }}>
            <span style={{ fontSize: 13, fontWeight: 500 }}>Try it free first — 2 questions, no card needed.</span>
            <span style={{ fontSize: 12, color: "var(--ink-3)" }}>Upload any paper, do the first two questions. One free trial per account.</span>
          </div>
          <Btn kind="ghost" size="sm" style={{ borderColor: "var(--hairline-strong)" }}>Start free trial</Btn>
        </div>

        <div className="bj-row" style={{ gap: 12, alignItems: "center" }}>
          <Btn kind="primary" size="md" style={{ background: "var(--accent)", color: "var(--bg)", borderColor: "var(--accent)", padding: "12px 22px" }}>
            Continue · 5 papers · ৳ 599
          </Btn>
          <Btn kind="ghost" size="md" style={{ borderColor: "var(--hairline-strong)" }}>Send to a parent to pay</Btn>
        </div>

        <div style={{ marginTop: 36, fontSize: 12, color: "var(--ink-3)", maxWidth: 640, lineHeight: 1.55 }}>
          Unused papers expire 30 days after purchase. Papers you've already started are yours forever.
          Refunds available within 3 days if no paper has been used.
        </div>
      </main>
    </div>
  );
}

// ── BYO paper setup ──────────────────────────────────────────────
function StudentWebPaperSetup() {
  return (
    <div className="bj bj-dark" style={{ width: 1320, height: 820, display: "flex", flexDirection: "column" }}>
      <StudentTopBar papers={5} />
      <main style={{ flex: 1, padding: "32px 64px", overflow: "hidden" }}>
        <div className="bj-row" style={{ justifyContent: "space-between", marginBottom: 22 }}>
          <Crumbs items={["Practice papers", "New paper"]} />
          <span style={{ fontSize: 12, color: "var(--ink-3)" }}>1 paper will be unlocked when setup succeeds</span>
        </div>

        <h1 className="bj-serif" style={{ fontSize: 28, fontWeight: 400, marginBottom: 8 }}>Set up a new practice paper</h1>
        <div className="bj-serif" style={{ fontSize: 15, color: "var(--ink-2)", lineHeight: 1.5, maxWidth: 640, marginBottom: 32 }}>
          Upload the question paper and matching mark scheme. Bujhchi extracts questions so you can practice one at a time.
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 18, marginBottom: 28 }}>
          <div className="bj-col" style={{ gap: 12 }}>
            <span style={{ fontSize: 13, fontWeight: 500 }}>Question paper</span>
            <div style={{
              padding: 22, borderRadius: 14,
              border: "1.5px dashed var(--hairline-strong)",
              background: "var(--bg-2)",
              minHeight: 180,
            }}>
              <div className="bj-col" style={{ alignItems: "center", gap: 10, justifyContent: "center", height: "100%" }}>
                <div style={{ width: 44, height: 44, borderRadius: 999, border: "1.5px solid var(--accent)", display: "grid", placeItems: "center", color: "var(--accent)", fontSize: 22 }}>↑</div>
                <span style={{ fontSize: 14 }}>Drop your question paper</span>
                <span style={{ fontSize: 11, color: "var(--ink-3)" }}>PDF up to 25MB · or <span style={{ color: "var(--accent)" }}>browse</span></span>
              </div>
            </div>
          </div>
          <div className="bj-col" style={{ gap: 12 }}>
            <div className="bj-row" style={{ justifyContent: "space-between" }}>
              <span style={{ fontSize: 13, fontWeight: 500 }}>Mark scheme</span>
              <Pill tone="sage">Uploaded</Pill>
            </div>
            <div style={{ padding: 18, borderRadius: 14, background: "var(--surface)", border: "1px solid var(--hairline)" }}>
              <div className="bj-row" style={{ gap: 14 }}>
                <div style={{ width: 48, height: 60, borderRadius: 4, background: "var(--bg-2)", border: "1px solid var(--hairline)", display: "grid", placeItems: "center", fontFamily: "var(--mono)", fontSize: 10, color: "var(--ink-3)" }}>MS</div>
                <div className="bj-col" style={{ gap: 4, flex: 1 }}>
                  <span style={{ fontSize: 13, fontWeight: 500 }}>9702-ms-on23.pdf</span>
                  <span className="bj-mono" style={{ fontSize: 11, color: "var(--ink-3)" }}>1.4 MB · 16 pages</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div style={{ marginTop: 8 }}>
          <span style={{ fontSize: 11, letterSpacing: 0.12, textTransform: "uppercase", color: "var(--ink-3)", fontWeight: 500 }}>Tag this paper (optional)</span>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: 12, marginTop: 8 }}>
            {[
              ["Board", "CIE"], ["Subject", "Physics 9702"],
              ["Paper", "P2"], ["Session", "Oct/Nov 2023"],
            ].map(([l, v], i) => (
              <div key={i} className="bj-col" style={{ gap: 4 }}>
                <span style={{ fontSize: 11, color: "var(--ink-3)" }}>{l}</span>
                <div style={{ padding: "10px 14px", border: "1px solid var(--hairline)", borderRadius: 8, fontSize: 13, background: "var(--surface)" }}>{v}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="bj-row" style={{ gap: 12, marginTop: 36, padding: "16px 18px", background: "var(--bg-2)", borderRadius: 10, border: "1px solid var(--hairline)" }}>
          <span className="bj-dot accent" style={{ marginTop: 5 }} />
          <div className="bj-col" style={{ flex: 1, gap: 4 }}>
            <span style={{ fontSize: 13, fontWeight: 500 }}>One paper unlock will be used when setup succeeds.</span>
            <span style={{ fontSize: 11, color: "var(--ink-3)" }}>You have <span className="bj-num" style={{ color: "var(--accent)" }}>5</span> papers in your pack. After this: 4 left.</span>
          </div>
        </div>

        <div className="bj-row" style={{ justifyContent: "flex-end", gap: 10, marginTop: 24 }}>
          <Btn kind="ghost" style={{ borderColor: "var(--hairline-strong)" }}>Cancel</Btn>
          <Btn kind="primary" style={{ background: "var(--accent)", color: "var(--bg)", borderColor: "var(--accent)" }}>Set up paper · use 1 unlock</Btn>
        </div>
      </main>
    </div>
  );
}

// ── Self-practice — question + instant feedback (post-grade) ──────
function StudentWebSelfPractice() {
  return (
    <div className="bj bj-dark" style={{ width: 1320, height: 980, display: "flex", flexDirection: "column" }}>
      <StudentTopBar papers={4} />
      <main style={{ flex: 1, display: "grid", gridTemplateColumns: "260px 1fr", overflow: "hidden" }}>
        {/* Question rail */}
        <aside style={{ padding: "24px 20px", background: "var(--bg-2)", borderRight: "1px solid var(--hairline)" }}>
          <Pill tone="ghost">CIE 9702/22 · Oct/Nov 2023</Pill>
          <h2 className="bj-serif" style={{ fontSize: 17, fontWeight: 500, marginTop: 12, marginBottom: 4 }}>Physics Paper 2</h2>
          <div style={{ fontSize: 11, color: "var(--ink-3)", marginBottom: 20 }}>Self-practice · private</div>

          <div className="bj-row" style={{ justifyContent: "space-between", marginBottom: 8 }}>
            <span style={{ fontSize: 11, letterSpacing: 0.12, textTransform: "uppercase", color: "var(--ink-3)", fontWeight: 500 }}>Progress</span>
            <span className="bj-mono" style={{ fontSize: 11 }}>3 of 8</span>
          </div>
          <ScoreBar value={3} max={8} tone="accent" />

          <div className="bj-col" style={{ gap: 4, marginTop: 22 }}>
            {[
              { n: "Q1", s: "done", m: "5/6" },
              { n: "Q2", s: "done", m: "4/8" },
              { n: "Q3", s: "active", m: "—" },
              { n: "Q4", s: "todo", m: "—" },
              { n: "Q5", s: "todo", m: "—" },
              { n: "Q6", s: "todo", m: "—" },
              { n: "Q7", s: "todo", m: "—" },
              { n: "Q8", s: "todo", m: "—" },
            ].map((q, i) => (
              <div key={i} className="bj-row" style={{
                padding: "9px 12px", borderRadius: 6, gap: 10,
                background: q.s === "active" ? "var(--surface)" : "transparent",
                border: q.s === "active" ? "1px solid var(--hairline-strong)" : "1px solid transparent",
              }}>
                <span className="bj-mono" style={{ fontSize: 12, color: "var(--ink-3)", minWidth: 22 }}>{q.n}</span>
                <span style={{ flex: 1, fontSize: 12, color: q.s === "active" ? "var(--ink)" : q.s === "done" ? "var(--ink-2)" : "var(--ink-3)" }}>
                  {q.s === "done" ? "Practiced" : q.s === "active" ? "Now" : "Locked"}
                </span>
                {q.s === "done" && <span className="bj-serif bj-num" style={{ fontSize: 11, color: "var(--ink-2)" }}>{q.m}</span>}
              </div>
            ))}
          </div>

          <Btn kind="ghost" size="md" style={{ width: "100%", justifyContent: "center", marginTop: 22, borderColor: "var(--hairline-strong)" }}>
            Save for later
          </Btn>
        </aside>

        {/* Center — feedback (just graded) */}
        <section style={{ overflow: "hidden", padding: "32px 48px" }}>
          {/* Just-graded reveal */}
          <div className="bj-row" style={{ gap: 12, marginBottom: 14 }}>
            <Pill tone="ghost">Q3 · Moments</Pill>
            <Pill tone="sage">Marked just now</Pill>
          </div>

          <div className="bj-row" style={{ gap: 28, alignItems: "center", marginBottom: 28, paddingBottom: 22, borderBottom: "1px solid var(--hairline)" }}>
            <MarkBadge value={2} max={3} tone="straw" size={72} />
            <div className="bj-col" style={{ flex: 1, gap: 4 }}>
              <h1 className="bj-serif" style={{ fontSize: 22, fontWeight: 500 }}>Almost full marks.</h1>
              <div className="bj-serif" style={{ fontSize: 14, color: "var(--ink-2)", lineHeight: 1.5, maxWidth: 520 }}>
                Method and calculation correct. Lost one mark on the final unit — Bujhchi shows you exactly what was expected.
              </div>
            </div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "240px 1fr", gap: 24 }}>
            <AnswerPhoto label="Your answer" w={240} h={300} />

            <div className="bj-col" style={{ gap: 18 }}>
              <div className="bj-col" style={{ gap: 8 }}>
                <span style={{ fontSize: 11, letterSpacing: 0.12, textTransform: "uppercase", color: "var(--ink-3)", fontWeight: 500 }}>Subpart marks</span>
                {[
                  { l: "Identifies pivot and perpendicular distance", m: "1/1", tone: "sage" },
                  { l: "Calculates F × d correctly", m: "1/1", tone: "sage" },
                  { l: "Final answer with unit (N m)", m: "0/1", tone: "clay", note: "You wrote 24, missing 'N m'." },
                ].map((r, i) => (
                  <div key={i} className="bj-row" style={{ gap: 12, padding: "10px 14px", border: "1px solid var(--hairline)", borderRadius: 8 }}>
                    <span className={`bj-dot ${r.tone}`} style={{ marginTop: 5 }} />
                    <div className="bj-col" style={{ flex: 1, gap: 2 }}>
                      <span style={{ fontSize: 13, color: "var(--ink-2)" }}>{r.l}</span>
                      {r.note && <span style={{ fontSize: 11, color: "var(--clay)" }}>{r.note}</span>}
                    </div>
                    <span className="bj-serif bj-num" style={{ fontSize: 14, color: r.tone === "clay" ? "var(--clay)" : "var(--sage)" }}>{r.m}</span>
                  </div>
                ))}
              </div>

              <div style={{ padding: 16, borderRadius: 10, background: "oklch(0.30 0.06 78 / 0.3)", borderLeft: "2px solid var(--accent)" }}>
                <div style={{ fontSize: 11, letterSpacing: 0.12, textTransform: "uppercase", color: "var(--accent)", fontWeight: 500, marginBottom: 6 }}>Examiner expects</div>
                <div className="bj-serif" style={{ fontSize: 14, color: "var(--ink)", lineHeight: 1.55 }}>
                  Moment = F × d = 40 × 0.6 = <strong>24 N m</strong>. The unit is always required for moments and forces — examiners will mark you down without it.
                </div>
              </div>

              <div className="bj-row" style={{ justifyContent: "space-between", gap: 10, paddingTop: 8 }}>
                <Btn kind="ghost" style={{ borderColor: "var(--hairline-strong)" }}>Re-read Q3</Btn>
                <Btn kind="primary" style={{ background: "var(--accent)", color: "var(--bg)", borderColor: "var(--accent)" }}>
                  Continue to Q4 →
                </Btn>
              </div>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}

// ── Revision library ─────────────────────────────────────────────
function StudentWebLibrary() {
  return (
    <div className="bj bj-dark" style={{ width: 1320, height: 900, display: "flex", flexDirection: "column" }}>
      <StudentTopBar papers={4} />
      <main style={{ flex: 1, padding: "32px 56px 40px", overflow: "hidden" }}>
        <div className="bj-row" style={{ justifyContent: "space-between", marginBottom: 26 }}>
          <Crumbs items={["Library"]} />
          <div className="bj-row" style={{ gap: 14, fontSize: 13, color: "var(--ink-3)" }}>
            <span>4 papers in your pack · expire 19 Jun</span>
            <Btn kind="ghost" size="sm" style={{ borderColor: "var(--hairline-strong)" }}>Buy more</Btn>
          </div>
        </div>

        <div className="bj-row" style={{ justifyContent: "space-between", alignItems: "flex-end", marginBottom: 22 }}>
          <div className="bj-col" style={{ gap: 6 }}>
            <h1 className="bj-serif" style={{ fontSize: 28, fontWeight: 400 }}>Your revision library</h1>
            <div style={{ fontSize: 13, color: "var(--ink-2)" }}>7 unlocked papers · grouped by subject</div>
          </div>
          <div className="bj-row" style={{ gap: 18, fontSize: 13 }}>
            <span style={{ color: "var(--ink)", borderBottom: "1.5px solid var(--accent)", paddingBottom: 6, fontWeight: 500 }}>All subjects</span>
            <span style={{ color: "var(--ink-3)" }}>Physics</span>
            <span style={{ color: "var(--ink-3)" }}>Maths</span>
            <span style={{ color: "var(--ink-3)" }}>Chemistry</span>
          </div>
        </div>

        <div className="bj-col" style={{ gap: 32 }}>
          {[
            {
              subj: "Physics", count: 4,
              papers: [
                { ref: "9702/22 · ON 2023", state: "complete", marks: "42/60", pct: 70, when: "Yesterday",  trial: false },
                { ref: "9702/21 · MJ 2023", state: "progress", marks: "18/40", pct: 45, when: "3 days ago", trial: false, qsDone: "3 of 5" },
                { ref: "9702/22 · MJ 2022", state: "complete", marks: "48/60", pct: 80, when: "Last week",  trial: false },
                { ref: "9702/21 · ON 2022", state: "trial",    marks: "—",     pct: null, when: "Apr 12",     trial: true,  qsDone: "2 of 5 · trial" },
              ],
            },
            {
              subj: "Maths", count: 2,
              papers: [
                { ref: "9709/12 · ON 2023", state: "complete", marks: "63/75", pct: 84, when: "Last week", trial: false },
                { ref: "9709/11 · ON 2023", state: "progress", marks: "22/50", pct: 44, when: "Apr 28",   trial: false, qsDone: "5 of 10" },
              ],
            },
          ].map((sec, si) => (
            <section key={si}>
              <SectionHead kicker={sec.subj} title={`${sec.count} papers`} action={<span style={{ fontSize: 12, color: "var(--accent)" }}>See all →</span>} />
              <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 14 }}>
                {sec.papers.map((p, i) => {
                  const stateMap = {
                    complete: { tone: "sage", label: "Completed" },
                    progress: { tone: "straw", label: p.qsDone },
                    trial:    { tone: "ghost", label: "Trial · 30-day grace" },
                  };
                  const st = stateMap[p.state];
                  return (
                    <div key={i} className="bj-card" style={{ padding: 18, background: "var(--surface)", borderColor: "var(--hairline)" }}>
                      <div className="bj-row" style={{ justifyContent: "space-between", marginBottom: 12 }}>
                        <span className="bj-mono" style={{ fontSize: 11, color: "var(--ink-3)" }}>{p.ref}</span>
                        {p.trial && <Pill tone="ghost">Trial</Pill>}
                      </div>
                      <div className="bj-row" style={{ gap: 12, alignItems: "center", marginBottom: 12 }}>
                        {p.state === "complete" ? (
                          <Ring value={p.pct} max={100} size={56} thickness={4} tone="sage"
                            label={<span style={{ fontSize: 13 }}>{p.pct}%</span>} />
                        ) : (
                          <div style={{ width: 56, height: 70, borderRadius: 4, background: "var(--bg-2)", border: "1px solid var(--hairline)", display: "grid", placeItems: "center", fontFamily: "var(--mono)", fontSize: 10, color: "var(--ink-3)" }}>QP</div>
                        )}
                        <div className="bj-col" style={{ gap: 2, flex: 1 }}>
                          {p.state === "complete" && <span className="bj-serif bj-num" style={{ fontSize: 15, fontWeight: 500 }}>{p.marks}</span>}
                          <span style={{ fontSize: 11, color: "var(--ink-3)" }}>{p.when}</span>
                        </div>
                      </div>
                      <Pill tone={st.tone}>{st.label}</Pill>
                      <div className="bj-row" style={{ gap: 6, marginTop: 14 }}>
                        <Btn kind="ghost" size="sm" style={{ flex: 1, justifyContent: "center", borderColor: "var(--hairline-strong)", fontSize: 11, padding: "6px 8px" }}>
                          {p.state === "complete" ? "Review" : "Continue"}
                        </Btn>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      </main>
    </div>
  );
}

// ── Share result modal ───────────────────────────────────────────
function StudentWebShare() {
  return (
    <div className="bj bj-dark" style={{ width: 1320, height: 820, position: "relative", overflow: "hidden" }}>
      <div style={{ position: "absolute", inset: 0, filter: "blur(2px)", opacity: 0.3, pointerEvents: "none" }}>
        <StudentTopBar papers={4} />
      </div>
      <div style={{ position: "absolute", inset: 0, background: "oklch(0.05 0.005 80 / 0.65)" }} />

      <div style={{
        position: "absolute", top: "50%", left: "50%", transform: "translate(-50%, -50%)",
        width: 620, background: "var(--surface)", borderRadius: 16,
        border: "1px solid var(--hairline-strong)",
        boxShadow: "0 24px 80px black",
        overflow: "hidden",
      }}>
        <div style={{ padding: 32 }}>
          <Pill tone="ghost" style={{ marginBottom: 14 }}>Optional · private by default</Pill>
          <h2 className="bj-serif" style={{ fontSize: 24, fontWeight: 400, lineHeight: 1.25, marginBottom: 12, textWrap: "pretty" }}>
            Share this result with a teacher?
          </h2>
          <div className="bj-serif" style={{ fontSize: 14, color: "var(--ink-2)", lineHeight: 1.55, marginBottom: 22 }}>
            Your self-practice is private. You can share this single paper with one of your teachers if you'd like their input. You can revoke sharing later.
          </div>

          <div className="bj-col" style={{ gap: 8, marginBottom: 22 }}>
            {[
              { t: "Mr. Tahmid Hasan",  b: "AS Physics · Sat 4 PM",  on: true },
              { t: "Mr. Tahmid Hasan",  b: "Revision Group",         on: false },
              { t: "Ms. Rashida Begum", b: "A-Level Maths · Fri",    on: false },
            ].map((b, i) => (
              <div key={i} className="bj-row" style={{
                padding: "12px 14px", gap: 12,
                background: b.on ? "oklch(0.30 0.06 78 / 0.3)" : "var(--bg-2)",
                border: b.on ? "1.5px solid var(--accent)" : "1px solid var(--hairline)",
                borderRadius: 8,
              }}>
                <Initials name={b.t} size={32} />
                <div className="bj-col" style={{ flex: 1, gap: 2 }}>
                  <span style={{ fontSize: 13, fontWeight: 500 }}>{b.t}</span>
                  <span style={{ fontSize: 11, color: "var(--ink-3)" }}>{b.b}</span>
                </div>
                <div style={{
                  width: 18, height: 18, borderRadius: 999,
                  background: b.on ? "var(--accent)" : "transparent",
                  border: "1.5px solid " + (b.on ? "var(--accent)" : "var(--hairline-strong)"),
                  color: b.on ? "var(--bg)" : "transparent",
                  display: "grid", placeItems: "center", fontSize: 10, fontWeight: 600,
                }}>✓</div>
              </div>
            ))}
          </div>

          <div className="bj-row" style={{ padding: "12px 14px", background: "var(--bg-2)", borderRadius: 8, gap: 10, marginBottom: 22 }}>
            <span className="bj-dot accent" style={{ marginTop: 5 }} />
            <span style={{ fontSize: 12, color: "var(--ink-3)", lineHeight: 1.5 }}>
              Mr. Tahmid will see this is a self-practice result, separate from your batch work. It will not change your batch grades.
            </span>
          </div>

          <div className="bj-row" style={{ gap: 12 }}>
            <Btn kind="ghost" style={{ flex: 1, justifyContent: "center", borderColor: "var(--hairline-strong)" }}>Keep private</Btn>
            <Btn kind="primary" style={{ flex: 2, justifyContent: "center", background: "var(--accent)", color: "var(--bg)", borderColor: "var(--accent)" }}>
              Share with Mr. Tahmid
            </Btn>
          </div>
        </div>
      </div>
    </div>
  );
}

Object.assign(window, {
  StudentWebPracticeShop, StudentWebPaperSetup, StudentWebSelfPractice, StudentWebLibrary, StudentWebShare,
});
