// DEV-ONLY preview helpers — faithful reproductions of the ui/ mockup
// components (MarkBadge, Ring, Sparkline, etc.) using inline styles + tokens.
// Used only by /preview/* pages. Safe to delete with the preview folder.
import type { CSSProperties, ReactNode } from "react";

export function Initials({ name, size = 32, tone = "ink" }: { name: string; size?: number; tone?: string }) {
  const init = name.trim().split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase();
  return (
    <span
      style={{
        width: size,
        height: size,
        borderRadius: 999,
        display: "grid",
        placeItems: "center",
        flexShrink: 0,
        fontSize: size * 0.36,
        fontWeight: 600,
        background: tone === "accent" ? "var(--accent-soft)" : "var(--surface-2)",
        color: tone === "accent" ? "var(--accent)" : "var(--ink-2)",
        border: "1px solid var(--hairline)",
      }}
    >
      {init}
    </span>
  );
}

export function Pill({ tone = "ghost", children }: { tone?: string; children: ReactNode }) {
  const styles: Record<string, CSSProperties> = {
    ghost: { background: "transparent", color: "var(--ink-3)", border: "1px solid var(--hairline)" },
    ink: { background: "var(--ink)", color: "var(--bg)", border: "1px solid var(--ink)" },
    clay: { background: "var(--clay-soft)", color: "var(--clay)", border: "1px solid var(--clay-soft)" },
    sage: { background: "var(--sage-soft)", color: "var(--sage)", border: "1px solid var(--sage-soft)" },
    straw: { background: "var(--straw-soft)", color: "var(--straw)", border: "1px solid var(--straw-soft)" },
  };
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        padding: "3px 10px",
        borderRadius: 999,
        fontSize: 11,
        fontWeight: 500,
        width: "fit-content",
        ...(styles[tone] ?? styles.ghost),
      }}
    >
      {children}
    </span>
  );
}

export function MarkBadge({ value, max, tone = "ink", size = 56 }: { value: string | number; max: string | number; tone?: string; size?: number }) {
  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: 12,
        display: "grid",
        placeItems: "center",
        flexShrink: 0,
        background: `var(--${tone}-soft)`,
        color: `var(--${tone})`,
        border: `1px solid var(--${tone}-soft)`,
      }}
    >
      <div style={{ fontFamily: "var(--serif)", fontVariantNumeric: "tabular-nums", fontSize: size * 0.32, fontWeight: 500, lineHeight: 1 }}>
        {value}
      </div>
      <div style={{ fontSize: size * 0.18, color: "var(--ink-3)" }}>/{max}</div>
    </div>
  );
}

export function FrequencyBar({ count, total, tone = "clay", width = 86 }: { count: number; total: number; tone?: string; width?: number }) {
  const pct = total > 0 ? Math.min(100, (count / total) * 100) : 0;
  return (
    <div style={{ width, height: 8, borderRadius: 999, background: "var(--surface-2)", overflow: "hidden" }}>
      <div style={{ width: `${pct}%`, height: "100%", background: `var(--${tone})`, borderRadius: 999 }} />
    </div>
  );
}

export function Ring({
  value,
  max,
  size = 120,
  thickness = 6,
  tone = "sage",
  label,
  sub,
}: {
  value: number;
  max: number;
  size?: number;
  thickness?: number;
  tone?: string;
  label?: ReactNode;
  sub?: string;
}) {
  const r = (size - thickness) / 2;
  const c = 2 * Math.PI * r;
  const frac = max > 0 ? value / max : 0;
  return (
    <div style={{ position: "relative", width: size, height: size, flexShrink: 0 }}>
      <svg width={size} height={size} style={{ transform: "rotate(-90deg)" }}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--hairline)" strokeWidth={thickness} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={`var(--${tone})`}
          strokeWidth={thickness}
          strokeDasharray={c}
          strokeDashoffset={c * (1 - frac)}
          strokeLinecap="round"
        />
      </svg>
      <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center" }}>
        <div style={{ textAlign: "center" }}>
          <div>{label}</div>
          {sub ? <div style={{ fontSize: 11, color: "var(--ink-3)", marginTop: 2 }}>{sub}</div> : null}
        </div>
      </div>
    </div>
  );
}

export function Sparkline({
  data,
  width = 540,
  height = 120,
  tone = "accent",
}: {
  data: { y: number }[];
  width?: number;
  height?: number;
  tone?: string;
}) {
  const pad = 8;
  const n = data.length;
  const pts = data.map((d, i) => {
    const x = pad + (i * (width - pad * 2)) / Math.max(1, n - 1);
    const y = pad + (1 - d.y) * (height - pad * 2);
    return { x, y };
  });
  const line = pts.map((p) => `${p.x},${p.y}`).join(" ");
  const area = `${pad},${height - pad} ${line} ${width - pad},${height - pad}`;
  return (
    <svg width="100%" viewBox={`0 0 ${width} ${height}`} style={{ display: "block" }}>
      <polygon points={area} fill={`var(--${tone}-soft)`} opacity={0.5} />
      <polyline points={line} fill="none" stroke={`var(--${tone})`} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      {pts.map((p, i) => (
        <circle key={i} cx={p.x} cy={p.y} r={3} fill="var(--bg)" stroke={`var(--${tone})`} strokeWidth={1.5} />
      ))}
    </svg>
  );
}

export function AnswerPhoto({ label, w = 260, h = 300 }: { label: string; w?: number; h?: number }) {
  return (
    <div
      style={{
        width: w,
        height: h,
        borderRadius: 8,
        background: "repeating-linear-gradient(135deg, var(--surface-2), var(--surface-2) 10px, var(--bg-2) 10px, var(--bg-2) 20px)",
        border: "1px solid var(--hairline)",
        display: "grid",
        placeItems: "center",
        position: "relative",
      }}
    >
      <span style={{ fontFamily: "var(--mono)", fontSize: 11, color: "var(--ink-3)", background: "var(--surface)", padding: "4px 10px", borderRadius: 6, border: "1px solid var(--hairline)" }}>
        {label}
      </span>
    </div>
  );
}

export function SectionHead({ kicker, title, hint, action }: { kicker: string; title: string; hint?: string; action?: ReactNode }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginBottom: 16 }}>
      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        <span style={{ fontSize: 11, letterSpacing: "0.12em", textTransform: "uppercase", color: "var(--ink-3)", fontWeight: 600 }}>{kicker}</span>
        <span style={{ fontFamily: "var(--serif)", fontSize: 17, fontWeight: 500 }}>{title}</span>
        {hint ? <span style={{ fontSize: 12, color: "var(--ink-3)" }}>{hint}</span> : null}
      </div>
      {action}
    </div>
  );
}
