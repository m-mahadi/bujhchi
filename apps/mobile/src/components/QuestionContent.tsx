import { type ReactNode } from "react";
import { StyleSheet, Text, View, type TextStyle } from "react-native";

import { colors } from "../theme/tokens";

// Renders question text that uses light markdown (tables, **bold**, *italic*)
// and LaTeX-ish math, WITHOUT a markdown dependency (RN 0.85 / React 19). The
// web renders the same content via react-markdown; this is the mobile twin.

const SUP = "⁰¹²³⁴⁵⁶⁷⁸⁹";
const SUB = "₀₁₂₃₄₅₆₇₈₉";

function cleanMath(input: string): string {
  return input
    .replace(/^\s*\**\s*(?:question\s*)?\d{1,2}\s*[.)\-:]\s*/i, "") // a leading "Q5." style number only (needs a separator, so "5 students" is safe)
    .replace(/\[diagram:[^\]]*]/gi, "")
    .replace(/\\begin\s*\{[a-z*]+\}|\\end\s*\{[a-z*]+\}/gi, "")
    .replace(/\\left\s*|\\right\s*/g, "")
    .replace(/\\(?:text|mathrm|mathbf|mathit|operatorname|mbox|textbf|textit)\s*\{([^{}]*)\}/g, "$1")
    .replace(/\\qquad|\\quad|\\,|\\!|\\;|\\:|~/g, " ")
    .replace(/\\\\/g, "\n")
    .replace(/\\rule\s*\{[^{}]*\}\s*\{[^{}]*\}/g, "______")
    .replace(/\\[dt]?frac\s*\{([^{}]+)\}\s*\{([^{}]+)\}/g, "($1)/($2)")
    .replace(/\\sqrt\s*\{([^{}]+)\}/g, "√($1)")
    .replace(/\\sqrt\s*(\d+)/g, "√$1")
    .replace(/\\times/g, "×")
    .replace(/\\div/g, "÷")
    .replace(/\\cdot/g, "·")
    .replace(/\\pm/g, "±")
    .replace(/\\leq?\b/g, "≤")
    .replace(/\\geq?\b/g, "≥")
    .replace(/\\neq?\b/g, "≠")
    .replace(/\\approx/g, "≈")
    .replace(/\\propto/g, "∝")
    .replace(/\\infty/g, "∞")
    .replace(/\\sum\b/g, "Σ")
    .replace(/\\(?:rightarrow|longrightarrow|to|implies|Rightarrow)\b/g, "→")
    .replace(/\^\s*\{?\\circ\}?/g, "°")
    .replace(/\\circ|\\degree/g, "°")
    .replace(/\\pi\b/g, "π")
    .replace(/\\theta\b/g, "θ")
    .replace(/\\alpha\b/g, "α")
    .replace(/\\beta\b/g, "β")
    .replace(/\\gamma\b/g, "γ")
    .replace(/\\delta\b/g, "δ")
    .replace(/\\Delta\b/g, "Δ")
    .replace(/\\mu\b/g, "μ")
    .replace(/\\lambda\b/g, "λ")
    .replace(/\\sigma\b/g, "σ")
    .replace(/\\rho\b/g, "ρ")
    .replace(/\\phi\b/g, "φ")
    .replace(/\\omega\b/g, "ω")
    .replace(/\\Omega\b|\\ohm\b/g, "Ω")
    .replace(/\\epsilon\b|\\varepsilon\b/g, "ε")
    .replace(/\\angle/g, "∠")
    .replace(/\\%/g, "%")
    .replace(/\^\s*\{?(-?\d)\}?/g, (_m, d: string) => (d.length === 1 ? (SUP[Number(d)] ?? `^${d}`) : `^${d}`))
    .replace(/_\s*\{?(\d)\}?/g, (_m, d: string) => SUB[Number(d)] ?? `_${d}`)
    .replace(/\$/g, "")
    .replace(/\\([a-zA-Z]+)/g, "$1")
    .replace(/[{}]/g, "")
    .trim();
}

function inline(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(\*\*[^*\n]+\*\*|\*[^*\n]+\*)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let key = 0;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const tok = m[0];
    if (tok.startsWith("**")) {
      out.push(<Text key={`b${key++}`} style={styles.bold}>{tok.slice(2, -2)}</Text>);
    } else {
      out.push(<Text key={`i${key++}`} style={styles.italic}>{tok.slice(1, -1)}</Text>);
    }
    last = m.index + tok.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

const isTableRow = (l: string) => /^\s*\|.*\|\s*$/.test(l);
const isSeparator = (l: string) => /^\s*\|?[\s:|-]*-{2,}[\s:|-]*\|?\s*$/.test(l);
const splitCells = (l: string) =>
  l.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());

function Table({ rows }: { rows: string[][] }) {
  const cols = Math.max(1, ...rows.map((r) => r.length));
  return (
    <View style={styles.table}>
      {rows.map((row, ri) => (
        <View key={ri} style={[styles.tr, ri > 0 && styles.trBorder]}>
          {Array.from({ length: cols }).map((_, ci) => (
            <View key={ci} style={[styles.td, ci > 0 && styles.tdBorder]}>
              <Text style={[styles.cell, ri === 0 && styles.cellHead]}>{inline(row[ci] ?? "")}</Text>
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

export function QuestionContent({
  text,
  color,
  align,
}: {
  text: string;
  color?: string;
  /** Paragraph alignment; the gallery mark reveal centres its feedback line. */
  align?: TextStyle["textAlign"];
}) {
  const lines = cleanMath(text).split(/\r?\n/);
  const blocks: ReactNode[] = [];
  let para: string[] = [];
  let key = 0;

  const flush = () => {
    const t = para.join("\n").replace(/\n{2,}/g, "\n").trim();
    para = [];
    if (t) {
      blocks.push(
        <Text key={`p${key++}`} style={[styles.text, color ? { color } : null, align ? { textAlign: align } : null]}>
          {inline(t)}
        </Text>,
      );
    }
  };

  for (let i = 0; i < lines.length; ) {
    const line = lines[i] ?? "";
    if (isTableRow(line)) {
      flush();
      const rows: string[][] = [];
      while (i < lines.length) {
        const r = lines[i] ?? "";
        if (!isTableRow(r)) break;
        if (!isSeparator(r)) rows.push(splitCells(r));
        i += 1;
      }
      if (rows.length) blocks.push(<Table key={`t${key++}`} rows={rows} />);
    } else {
      para.push(line);
      i += 1;
    }
  }
  flush();
  return <View>{blocks}</View>;
}

const styles = StyleSheet.create({
  text: { color: colors.ink, fontSize: 15, lineHeight: 23 } as TextStyle,
  bold: { fontWeight: "700" } as TextStyle,
  italic: { fontStyle: "italic" } as TextStyle,
  table: {
    borderWidth: 1,
    borderColor: colors.hairline,
    borderRadius: 8,
    overflow: "hidden",
    marginVertical: 8,
  },
  tr: { flexDirection: "row" },
  trBorder: { borderTopWidth: 1, borderTopColor: colors.hairline },
  td: { flex: 1, paddingVertical: 7, paddingHorizontal: 8, justifyContent: "center" },
  tdBorder: { borderLeftWidth: 1, borderLeftColor: colors.hairline },
  cell: { color: colors.ink2, fontSize: 13, lineHeight: 18 } as TextStyle,
  cellHead: { color: colors.ink, fontWeight: "700" } as TextStyle,
});
