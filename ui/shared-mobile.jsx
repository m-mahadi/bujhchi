// Bujhchi — Mobile design system primitives.
// Native conventions: large titles, segmented controls, list rows,
// bottom tabs, action sheets, swipe affordances, tab pills.

// Large title nav bar — iOS-style. Scrolls in/out conceptually.
const MNav = ({ title, sub, leading, trailing, large = true }) => (
  <div className="mob-col" style={{ padding: "8px 18px 16px", gap: 6 }}>
    <div className="mob-row" style={{ justifyContent: "space-between", minHeight: 30 }}>
      <div className="mob-row" style={{ gap: 4 }}>{leading}</div>
      <div className="mob-row" style={{ gap: 14 }}>{trailing}</div>
    </div>
    {large && (
      <div className="mob-col" style={{ gap: sub ? 2 : 0 }}>
        <h1 className="mob-serif" style={{ fontSize: 30, fontWeight: 500, lineHeight: 1.12 }}>{title}</h1>
        {sub && <div style={{ fontSize: 13, color: "var(--m-ink-3)" }}>{sub}</div>}
      </div>
    )}
  </div>
);

// Back chevron
const MBack = ({ label = "Back" }) => (
  <span style={{ fontSize: 16, color: "var(--m-accent)", display: "inline-flex", alignItems: "center", gap: 4 }}>
    <span style={{ fontWeight: 600, marginTop: -1 }}>‹</span>{label}
  </span>
);

const MIconBtn = ({ children, color = "var(--m-accent)" }) => (
  <span style={{ fontSize: 17, color, fontWeight: 500 }}>{children}</span>
);

// Segmented control — Apple's classic 2-3 way segment
const MSeg = ({ options, value, dark = false }) => (
  <div className="mob-row" style={{
    background: dark ? "var(--m-bg-2)" : "var(--m-surface-2)",
    padding: 3, borderRadius: 10, gap: 0,
    border: "1px solid var(--m-hairline)",
  }}>
    {options.map((o, i) => (
      <div key={i} style={{
        flex: 1, textAlign: "center", padding: "8px 10px",
        background: o === value ? "var(--m-surface)" : "transparent",
        borderRadius: 8, fontSize: 13,
        fontWeight: o === value ? 500 : 400,
        color: o === value ? "var(--m-ink)" : "var(--m-ink-2)",
        boxShadow: o === value ? "0 1px 2px oklch(0.22 0.008 80 / 0.08)" : "none",
      }}>{o}</div>
    ))}
  </div>
);

// Section header — Apple-style group caption
const MGroupHeader = ({ children, action }) => (
  <div className="mob-row" style={{
    padding: "0 18px 8px",
    justifyContent: "space-between",
    fontSize: 11, letterSpacing: 0.12,
    textTransform: "uppercase", color: "var(--m-ink-3)", fontWeight: 600,
  }}>
    <span>{children}</span>
    {action && <span style={{ textTransform: "none", letterSpacing: 0, fontWeight: 500, color: "var(--m-accent)" }}>{action}</span>}
  </div>
);

// List row with chevron
const MListRow = ({ leading, label, sub, trailing, chevron = true, danger = false }) => (
  <div className="mob-row-item">
    {leading && <div style={{ flexShrink: 0 }}>{leading}</div>}
    <div className="mob-col" style={{ flex: 1, gap: 2 }}>
      <span style={{ fontSize: 15, color: danger ? "var(--m-clay)" : "var(--m-ink)" }}>{label}</span>
      {sub && <span style={{ fontSize: 12, color: "var(--m-ink-3)", lineHeight: 1.35 }}>{sub}</span>}
    </div>
    {trailing}
    {chevron && <span style={{ color: "var(--m-ink-4)", fontSize: 16 }}>›</span>}
  </div>
);

// Bottom tab bar
const MTabBar = ({ tabs = [], dark = false }) => (
  <div style={{
    background: "var(--m-surface)",
    borderTop: "1px solid var(--m-hairline)",
    padding: "8px 0 18px",
    display: "grid",
    gridTemplateColumns: `repeat(${tabs.length}, 1fr)`,
  }}>
    {tabs.map((t, i) => (
      <div key={i} className="mob-col" style={{ alignItems: "center", gap: 4 }}>
        <div style={{
          width: 24, height: 24, borderRadius: 6,
          background: t.on ? "var(--m-accent)" : "transparent",
          border: t.on ? "none" : "1.5px solid var(--m-hairline-strong)",
          display: "grid", placeItems: "center",
          color: t.on ? "var(--m-surface)" : "var(--m-ink-3)",
          fontSize: 11, fontWeight: 600,
        }}>{t.icon ?? ""}</div>
        <span style={{ fontSize: 10, color: t.on ? "var(--m-ink)" : "var(--m-ink-3)", fontWeight: t.on ? 500 : 400 }}>{t.label}</span>
      </div>
    ))}
  </div>
);

// Mobile button — proper touch target, full-width default
const MBtn = ({ children, kind = "primary", style, full = false, leading, trailing, size = "md" }) => {
  const s = {
    primary: { bg: "var(--m-accent)", c: "white", b: "var(--m-accent)" },
    accent:  { bg: "var(--m-accent)", c: "var(--m-bg)", b: "var(--m-accent)" },
    ink:     { bg: "var(--m-ink)", c: "var(--m-bg)", b: "var(--m-ink)" },
    ghost:   { bg: "transparent", c: "var(--m-ink)", b: "var(--m-hairline-strong)" },
    plain:   { bg: "transparent", c: "var(--m-accent)", b: "transparent" },
    soft:    { bg: "var(--m-accent-soft)", c: "var(--m-accent)", b: "transparent" },
  }[kind];
  const pad  = size === "sm" ? "8px 14px" : "13px 18px";
  const fs   = size === "sm" ? 13 : 15;
  return (
    <button style={{
      display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8,
      padding: pad, fontSize: fs, fontWeight: 500,
      background: s.bg, color: s.c,
      border: `1px solid ${s.b}`, borderRadius: 12,
      fontFamily: "var(--m-sans)", letterSpacing: 0,
      width: full ? "100%" : "auto",
      ...style,
    }}>{leading}{children}{trailing}</button>
  );
};

// Mobile pill / chip
const MChip = ({ children, tone = "ink", style }) => {
  const palette = {
    ink:    ["var(--m-surface-2)", "var(--m-ink-2)"],
    accent: ["var(--m-accent-soft)","var(--m-accent)"],
    clay:   ["var(--m-clay-soft)", "var(--m-clay)"],
    sage:   ["var(--m-sage-soft)", "var(--m-sage)"],
    straw:  ["var(--m-straw-soft)","oklch(0.42 0.06 75)"],
    ghost:  ["transparent", "var(--m-ink-3)"],
  }[tone];
  return (
    <span style={{
      display: "inline-flex", alignItems: "center", gap: 6,
      padding: "4px 10px", borderRadius: 999,
      background: palette[0], color: palette[1],
      fontSize: 11, fontWeight: 500,
      fontFamily: "var(--m-sans)", letterSpacing: 0.02,
      border: tone === "ghost" ? "1px solid var(--m-hairline)" : "none",
      whiteSpace: "nowrap",
      ...style,
    }}>{children}</span>
  );
};

// Stat tile: 4-up grid item
const MStatTile = ({ label, value, sub, tone = "ink" }) => (
  <div className="mob-col" style={{
    background: "var(--m-surface)", border: "1px solid var(--m-hairline)",
    borderRadius: 14, padding: 14, gap: 4,
  }}>
    <span className="mob-serif mob-num" style={{ fontSize: 22, fontWeight: 500, color: `var(--m-${tone})` }}>{value}</span>
    <span style={{ fontSize: 11, color: "var(--m-ink-3)" }}>{label}</span>
    {sub && <span style={{ fontSize: 10, color: "var(--m-ink-4)", marginTop: 2 }}>{sub}</span>}
  </div>
);

// Initials avatar — mobile
const MInitials = ({ name, size = 36, tone = "ink" }) => {
  const parts = name.trim().split(/\s+/);
  const i = ((parts[0]?.[0] || "") + (parts[1]?.[0] || "")).toUpperCase();
  const bg = {
    ink:   "oklch(0.92 0.006 80)",
    clay:  "var(--m-clay-soft)",
    sage:  "var(--m-sage-soft)",
    straw: "var(--m-straw-soft)",
    accent:"var(--m-accent-soft)",
  }[tone];
  const fg = {
    ink:   "var(--m-ink-2)",
    clay:  "var(--m-clay)",
    sage:  "var(--m-sage)",
    straw: "var(--m-straw)",
    accent:"var(--m-accent)",
  }[tone];
  return (
    <div style={{
      width: size, height: size, borderRadius: 999,
      background: bg, color: fg,
      display: "grid", placeItems: "center",
      fontFamily: "var(--m-sans)", fontSize: size * 0.36, fontWeight: 500,
      flex: "0 0 auto",
    }}>{i}</div>
  );
};

// Score ring (mobile-sized)
const MRing = ({ value, max, size = 80, label, sub, tone = "accent", thickness = 6 }) => {
  const pct = Math.max(0, Math.min(1, value / max));
  const r = (size - thickness) / 2;
  const C = 2 * Math.PI * r;
  const off = C * (1 - pct);
  const c = { accent: "var(--m-accent)", ink: "var(--m-ink)", clay: "var(--m-clay)", sage: "var(--m-sage)", straw: "var(--m-straw)" }[tone];
  return (
    <div className="mob-col" style={{ width: size, alignItems: "center" }}>
      <div style={{ width: size, height: size, position: "relative" }}>
        <svg width={size} height={size} style={{ transform: "rotate(-90deg)" }}>
          <circle cx={size/2} cy={size/2} r={r} fill="none" stroke="var(--m-hairline)" strokeWidth={thickness} />
          <circle cx={size/2} cy={size/2} r={r} fill="none" stroke={c} strokeWidth={thickness}
            strokeDasharray={C} strokeDashoffset={off} strokeLinecap="round" />
        </svg>
        <div style={{
          position: "absolute", inset: 0, display: "grid", placeItems: "center",
          fontFamily: "var(--m-serif)", fontSize: size * 0.28, color: "var(--m-ink)",
          fontVariantNumeric: "tabular-nums",
        }}>{label}</div>
      </div>
      {sub && <div style={{ fontSize: 11, color: "var(--m-ink-3)", marginTop: 6 }}>{sub}</div>}
    </div>
  );
};

// Mark badge — mobile
const MMarkBadge = ({ value, max, size = 56, tone = "ink" }) => {
  const c = { ink: "var(--m-ink)", clay: "var(--m-clay)", sage: "var(--m-sage)", straw: "var(--m-straw)", accent: "var(--m-accent)" }[tone];
  return (
    <div className="mob-col" style={{
      width: size, height: size, borderRadius: 999,
      border: "1.5px solid var(--m-hairline-strong)",
      alignItems: "center", justifyContent: "center",
      lineHeight: 1, gap: 1, flex: "0 0 auto",
    }}>
      <span className="mob-serif mob-num" style={{ fontSize: size * 0.34, color: c, fontWeight: 500 }}>{value}</span>
      <span className="mob-mono" style={{ fontSize: 9, color: "var(--m-ink-3)" }}>/ {max}</span>
    </div>
  );
};

// Photo placeholder
const MPhoto = ({ label = "Photo", h = 200, w = "100%" }) => (
  <div style={{
    width: w, height: h, borderRadius: 12, position: "relative",
    background:
      "repeating-linear-gradient(45deg, oklch(0.93 0.006 80) 0 6px, oklch(0.97 0.005 80) 6px 12px)",
    border: "1px solid var(--m-hairline)",
    display: "grid", placeItems: "center",
    fontFamily: "var(--m-mono)", fontSize: 11, color: "var(--m-ink-3)",
  }}>{label}</div>
);

// Sparkline — mobile
const MSpark = ({ data, width = 320, height = 64, tone = "accent" }) => {
  const c = { accent: "var(--m-accent)", clay: "var(--m-clay)", sage: "var(--m-sage)", ink: "var(--m-ink-2)" }[tone];
  const pad = 6;
  const W = width - pad * 2, H = height - pad * 2;
  const n = data.length;
  if (!n) return null;
  const xs = data.map((_, i) => pad + (n === 1 ? W/2 : (i / (n - 1)) * W));
  const ys = data.map(d => pad + (1 - d.y) * H);
  const path = xs.map((x, i) => `${i ? "L" : "M"}${x.toFixed(1)},${ys[i].toFixed(1)}`).join(" ");
  return (
    <svg width={width} height={height} style={{ display: "block" }}>
      <line x1={pad} x2={width - pad} y1={pad + H * 0.5} y2={pad + H * 0.5}
        stroke="var(--m-hairline)" strokeDasharray="2 3" />
      <path d={path} fill="none" stroke={c} strokeWidth={2} />
      {xs.map((x, i) => (
        <circle key={i} cx={x} cy={ys[i]} r={3} fill="var(--m-surface)" stroke={c} strokeWidth={1.5} />
      ))}
    </svg>
  );
};

// Mobile distribution histogram
const MDist = ({ buckets, width = 240, height = 40 }) => {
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
              fill="var(--m-accent)" opacity={0.85} rx={1.5} />
            <rect x={0} y={height - 8} width={bw} height={1} fill="var(--m-hairline-strong)" />
          </g>
        );
      })}
    </svg>
  );
};

// Frequency bar mobile
const MFreq = ({ count, total, tone = "clay", width = 140 }) => {
  const pct = Math.max(0, Math.min(1, count / total));
  const c = { clay: "var(--m-clay)", sage: "var(--m-sage)", straw: "var(--m-straw)", accent: "var(--m-accent)" }[tone];
  return (
    <div style={{ width, height: 6, borderRadius: 3, background: "var(--m-surface-2)", border: "1px solid var(--m-hairline)" }}>
      <div style={{ width: `${pct*100}%`, height: "100%", background: c, borderRadius: 3 }} />
    </div>
  );
};

// Mobile logo
const MLogo = ({ size = 18 }) => (
  <div className="mob-row" style={{ gap: 8, alignItems: "center" }}>
    <svg width={size} height={size} viewBox="0 0 24 24" style={{ display: "block" }}>
      <path d="M 5 4 L 5 20 M 5 12 Q 14 12 14 4 M 5 12 Q 16 12 17 19"
        stroke="var(--m-ink)" strokeWidth="1.6" fill="none" strokeLinecap="round" />
      <circle cx="19.5" cy="5" r="1.2" fill="var(--m-ink)" />
    </svg>
    <span className="mob-serif" style={{ fontSize: size, color: "var(--m-ink)", fontWeight: 500 }}>
      Bujhchi
    </span>
  </div>
);

Object.assign(window, {
  MNav, MBack, MIconBtn, MSeg, MGroupHeader, MListRow, MTabBar,
  MBtn, MChip, MStatTile, MInitials, MRing, MMarkBadge, MPhoto, MSpark, MDist, MFreq, MLogo,
});
