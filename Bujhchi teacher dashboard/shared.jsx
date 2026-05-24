// Bujhchi — Shared UI primitives
// Calm and precise. No emoji. Hairlines over shadows. Serif numbers.

const Initials = ({ name, size = 28, tone = "ink" }) => {
  const parts = name.trim().split(/\s+/);
  const i = ((parts[0]?.[0] || "") + (parts[1]?.[0] || "")).toUpperCase();
  const bg = {
    ink:   "oklch(0.92 0.005 80)",
    clay:  "var(--clay-soft)",
    sage:  "var(--sage-soft)",
    straw: "var(--straw-soft)",
    accent:"var(--accent-soft)",
  }[tone];
  const fg = {
    ink:   "var(--ink-2)",
    clay:  "var(--clay)",
    sage:  "var(--sage)",
    straw: "var(--straw)",
    accent:"var(--accent)",
  }[tone];
  return (
    <div style={{
      width: size, height: size, borderRadius: 999,
      background: bg, color: fg,
      display: "grid", placeItems: "center",
      fontFamily: "var(--sans)", fontSize: size * 0.38, fontWeight: 500,
      letterSpacing: 0, flex: "0 0 auto",
    }}>{i}</div>
  );
};

const Pill = ({ children, tone = "ink", style }) => {
  const palette = {
    ink:    ["var(--surface-2)", "var(--ink-2)"],
    accent: ["var(--accent-soft)","var(--accent)"],
    clay:   ["var(--clay-soft)","var(--clay)"],
    sage:   ["var(--sage-soft)","var(--sage)"],
    straw:  ["var(--straw-soft)", "oklch(0.42 0.06 75)"],
    ghost:  ["transparent", "var(--ink-3)"],
  }[tone];
  return (
    <span style={{
      display: "inline-flex", alignItems: "center", gap: 6,
      padding: "3px 9px", borderRadius: 999,
      background: palette[0], color: palette[1],
      fontSize: 11, fontWeight: 500,
      fontFamily: "var(--sans)",
      letterSpacing: 0.02,
      border: tone === "ghost" ? "1px solid var(--hairline)" : "none",
      whiteSpace: "nowrap",
      ...style,
    }}>{children}</span>
  );
};

const Btn = ({ children, kind = "ghost", size = "md", style, onClick }) => {
  const pad = size === "sm" ? "6px 12px" : "9px 16px";
  const fs  = size === "sm" ? 13 : 14;
  const s = {
    primary: { bg: "var(--ink)", c: "var(--bg)", b: "var(--ink)" },
    ghost:   { bg: "transparent", c: "var(--ink-2)", b: "var(--hairline)" },
    accent:  { bg: "var(--accent)", c: "white", b: "var(--accent)" },
    plain:   { bg: "transparent", c: "var(--ink-2)", b: "transparent" },
  }[kind];
  return (
    <button onClick={onClick} style={{
      padding: pad, fontSize: fs, fontWeight: 500,
      background: s.bg, color: s.c,
      border: `1px solid ${s.b}`, borderRadius: 8,
      fontFamily: "var(--sans)", cursor: "pointer",
      letterSpacing: 0,
      display: "inline-flex", alignItems: "center", gap: 8,
      ...style,
    }}>{children}</button>
  );
};

// Big serif label for class diagnosis sentence
const Diagnosis = ({ children, style }) => (
  <h2 className="bj-serif" style={{
    fontWeight: 400, fontSize: 28, lineHeight: 1.25,
    color: "var(--ink)", textWrap: "pretty", maxWidth: 720,
    ...style,
  }}>{children}</h2>
);

// Section heading
const SectionHead = ({ kicker, title, hint, action }) => (
  <div className="bj-row" style={{ justifyContent: "space-between", alignItems: "flex-end", marginBottom: 14 }}>
    <div className="bj-col" style={{ gap: 4 }}>
      {kicker && <div style={{ fontSize: 11, letterSpacing: 0.12, textTransform: "uppercase", color: "var(--ink-3)", fontWeight: 500 }}>{kicker}</div>}
      <h3 className="bj-serif" style={{ fontSize: 18, fontWeight: 500, color: "var(--ink)" }}>{title}</h3>
      {hint && <div style={{ fontSize: 12, color: "var(--ink-3)" }}>{hint}</div>}
    </div>
    {action}
  </div>
);

// Score bar: a thin track showing a value out of max
const ScoreBar = ({ value, max, tone = "ink", width = "100%", height = 4 }) => {
  const pct = Math.max(0, Math.min(1, value / max));
  const c = {
    ink: "var(--ink)", accent: "var(--accent)",
    clay: "var(--clay)", sage: "var(--sage)", straw: "var(--straw)",
  }[tone];
  return (
    <div style={{ width, height, background: "var(--hairline)", borderRadius: 999, overflow: "hidden" }}>
      <div style={{ width: `${pct*100}%`, height: "100%", background: c }} />
    </div>
  );
};

// Frequency bar for weak points: shows count out of class size, with marker
const FrequencyBar = ({ count, total, tone = "clay", width = 140 }) => {
  const pct = Math.max(0, Math.min(1, count / total));
  const c = { clay: "var(--clay)", sage: "var(--sage)", straw: "var(--straw)", accent: "var(--accent)" }[tone];
  return (
    <div style={{ width, position: "relative" }}>
      <div style={{ width: "100%", height: 6, borderRadius: 2, background: "var(--surface-2)", border: "1px solid var(--hairline)" }}>
        <div style={{ width: `${pct*100}%`, height: "100%", background: c, borderRadius: 2 }} />
      </div>
    </div>
  );
};

// Tiny distribution histogram (score buckets)
const Distribution = ({ buckets, total, width = 220, height = 36 }) => {
  const max = Math.max(...buckets);
  const n = buckets.length;
  const bw = (width - (n - 1) * 3) / n;
  return (
    <svg width={width} height={height} style={{ display: "block" }}>
      {buckets.map((v, i) => {
        const h = max ? (v / max) * (height - 10) : 0;
        return (
          <g key={i} transform={`translate(${i * (bw + 3)}, 0)`}>
            <rect x={0} y={height - h - 8} width={bw} height={h}
              fill="var(--accent)" opacity={0.85} rx={1} />
            <rect x={0} y={height - 8} width={bw} height={1} fill="var(--hairline-strong)" />
          </g>
        );
      })}
    </svg>
  );
};

// Sparkline for student / batch trends. data: [{x: 'A1', y: 0.62}, ...]
const Sparkline = ({ data, width = 220, height = 56, tone = "accent" }) => {
  const c = { accent: "var(--accent)", clay: "var(--clay)", sage: "var(--sage)", ink: "var(--ink-2)" }[tone];
  const pad = 6;
  const W = width - pad * 2, H = height - pad * 2;
  const n = data.length;
  if (!n) return null;
  const xs = data.map((_, i) => pad + (n === 1 ? W/2 : (i / (n - 1)) * W));
  const ys = data.map(d => pad + (1 - d.y) * H);
  const path = xs.map((x, i) => `${i ? "L" : "M"}${x.toFixed(1)},${ys[i].toFixed(1)}`).join(" ");
  return (
    <svg width={width} height={height} style={{ display: "block" }}>
      {/* hairline baseline at 50% */}
      <line x1={pad} x2={width - pad} y1={pad + H * 0.5} y2={pad + H * 0.5}
        stroke="var(--hairline)" strokeDasharray="2 3" />
      <path d={path} fill="none" stroke={c} strokeWidth={1.5} />
      {xs.map((x, i) => (
        <circle key={i} cx={x} cy={ys[i]} r={2.2} fill="var(--surface)" stroke={c} strokeWidth={1.2} />
      ))}
    </svg>
  );
};

// Photo placeholder for answer images
const AnswerPhoto = ({ label = "Answer photo", w = 200, h = 140 }) => (
  <div style={{
    width: w, height: h, borderRadius: 8, position: "relative",
    background:
      "repeating-linear-gradient(45deg, oklch(0.94 0.006 80) 0 6px, oklch(0.97 0.005 80) 6px 12px)",
    border: "1px solid var(--hairline)",
    display: "grid", placeItems: "center",
    fontFamily: "var(--mono)", fontSize: 11, color: "var(--ink-3)",
  }}>{label}</div>
);

// Mark badge — round serif number like "24/40"
const MarkBadge = ({ value, max, size = 56, tone = "ink" }) => {
  const c = { ink: "var(--ink)", clay: "var(--clay)", sage: "var(--sage)", accent: "var(--accent)" }[tone];
  return (
    <div className="bj-col" style={{
      width: size, height: size, borderRadius: 999,
      border: "1px solid var(--hairline-strong)",
      alignItems: "center", justifyContent: "center",
      lineHeight: 1, gap: 1, flex: "0 0 auto",
    }}>
      <span className="bj-serif bj-num" style={{ fontSize: size * 0.32, color: c, fontWeight: 500 }}>{value}</span>
      <span className="bj-mono" style={{ fontSize: 9, color: "var(--ink-3)", letterSpacing: 0.04 }}>/ {max}</span>
    </div>
  );
};

// Donut / ring for class average etc.
const Ring = ({ value, max, size = 72, label, sub, tone = "accent", thickness = 5 }) => {
  const pct = Math.max(0, Math.min(1, value / max));
  const r = (size - thickness) / 2;
  const C = 2 * Math.PI * r;
  const off = C * (1 - pct);
  const c = { accent: "var(--accent)", ink: "var(--ink)", clay: "var(--clay)", sage: "var(--sage)" }[tone];
  return (
    <div className="bj-col" style={{ width: size, alignItems: "center" }}>
      <div style={{ width: size, height: size, position: "relative" }}>
        <svg width={size} height={size} style={{ transform: "rotate(-90deg)" }}>
          <circle cx={size/2} cy={size/2} r={r} fill="none" stroke="var(--hairline)" strokeWidth={thickness} />
          <circle cx={size/2} cy={size/2} r={r} fill="none" stroke={c} strokeWidth={thickness}
            strokeDasharray={C} strokeDashoffset={off} strokeLinecap="round" />
        </svg>
        <div style={{
          position: "absolute", inset: 0, display: "grid", placeItems: "center",
          fontFamily: "var(--serif)", fontSize: size * 0.28, color: "var(--ink)",
          fontVariantNumeric: "tabular-nums",
        }}>{label}</div>
      </div>
      {sub && <div style={{ fontSize: 11, color: "var(--ink-3)", marginTop: 6 }}>{sub}</div>}
    </div>
  );
};

// Logo + wordmark — keep simple, original
const Logo = ({ size = 18, color = "var(--ink)" }) => (
  <div className="bj-row" style={{ gap: 8, alignItems: "center" }}>
    <svg width={size} height={size} viewBox="0 0 24 24" style={{ display: "block" }}>
      {/* a serif-inspired arc-and-dot mark */}
      <path d="M 5 4 L 5 20 M 5 12 Q 14 12 14 4 M 5 12 Q 16 12 17 19"
        stroke={color} strokeWidth="1.6" fill="none" strokeLinecap="round" />
      <circle cx="19.5" cy="5" r="1.2" fill={color} />
    </svg>
    <span className="bj-serif" style={{ fontSize: size, color, letterSpacing: -0.01, fontWeight: 500 }}>
      Bujhchi
    </span>
  </div>
);

// Web app chrome --------------------------------------------------------
const WebTopBar = ({ teacherName = "Tahmid Hasan", balance = 312, planDays = 19, plain = false }) => (
  <div className="bj-row bj-hair-b" style={{
    height: 56, padding: "0 28px",
    background: "var(--surface)",
    justifyContent: "space-between",
  }}>
    <div className="bj-row" style={{ gap: 28 }}>
      <Logo size={17} />
      {!plain && (
        <nav className="bj-row" style={{ gap: 22, fontSize: 13, color: "var(--ink-2)" }}>
          <span style={{ color: "var(--ink)", fontWeight: 500 }}>Batches</span>
          <span>Assignments</span>
          <span>Students</span>
          <span>Library</span>
        </nav>
      )}
    </div>
    <div className="bj-row" style={{ gap: 18, fontSize: 12, color: "var(--ink-3)" }}>
      <div className="bj-row" style={{ gap: 6 }}>
        <span className="bj-mono">{balance}</span>
        <span>checks</span>
        <span style={{ color: "var(--ink-4)" }}>·</span>
        <span>{planDays}d left</span>
      </div>
      <div className="bj-row" style={{ gap: 8, paddingLeft: 18, borderLeft: "1px solid var(--hairline)" }}>
        <Initials name={teacherName} size={26} />
        <span style={{ fontSize: 13, color: "var(--ink-2)" }}>{teacherName}</span>
      </div>
    </div>
  </div>
);

// Breadcrumb path component
const Crumbs = ({ items }) => (
  <div className="bj-row" style={{ gap: 8, fontSize: 12, color: "var(--ink-3)", fontFamily: "var(--sans)" }}>
    {items.map((it, i) => (
      <React.Fragment key={i}>
        {i > 0 && <span style={{ color: "var(--ink-4)" }}>/</span>}
        <span style={{ color: i === items.length - 1 ? "var(--ink)" : "var(--ink-3)" }}>{it}</span>
      </React.Fragment>
    ))}
  </div>
);

Object.assign(window, {
  Initials, Pill, Btn, Diagnosis, SectionHead, ScoreBar, FrequencyBar,
  Distribution, Sparkline, AnswerPhoto, MarkBadge, Ring, Logo, WebTopBar, Crumbs,
});
