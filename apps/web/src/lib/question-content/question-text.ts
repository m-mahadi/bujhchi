const LEADING_QUESTION_RE = /^\s*\**\s*(?:question\s*)?\d{1,2}\s*[.)\-:]?\s*/i;
const SPACING_MACRO_RE = /\\qquad|\\quad|\\,|\\!/g;
const DIAGRAM_MARKER_RE = /\[diagram:[^\]]*]/gi;
const PREVIEW_MAX_LENGTH = 220;

type CleanOptions = {
  stripLeadingQuestionNumber?: boolean;
  removeDiagramMarkers?: boolean;
  collapseWhitespace?: boolean;
  maxLength?: number;
  wrapBareMath?: boolean;
};

// Bare LaTeX constructs that the OCR left un-delimited (no surrounding $...$),
// so react-markdown/KaTeX renders them literally. Ordered longest-first so the
// regex consumes whole constructs (\frac{..}{..}) before their inner pieces.
const MATH_CONSTRUCT_RE = new RegExp(
  [
    "\\\\frac\\s*\\{[^{}]*\\}\\s*\\{[^{}]*\\}", // \frac{a}{b}
    "\\\\sqrt\\s*\\{[^{}]*\\}", // \sqrt{...}
    "\\\\[a-zA-Z]+\\s*\\{[^{}]*\\}", // \vec{OA}, \mathbf{a}
    "\\\\[a-zA-Z]+", // \mapsto, \pi, \leq, \ln
    "[A-Za-z0-9)\\]}]\\s*[\\^_]\\s*\\{[^{}]*\\}", // x^{...}, a_{...}
    "[A-Za-z0-9)\\]}]\\s*[\\^_]\\s*-?[\\dA-Za-z]+", // x^2, g^-1, a_n
  ].join("|"),
  "g",
);

// Spans that must NOT be re-wrapped: existing math, diagram tokens, table rows.
const PROTECTED_SPAN_RE = /\$\$[\s\S]*?\$\$|\$[^$\n]*?\$|\[diagram:[^\]]*]|^\s*\|.*\|\s*$/gim;

function wrapConstructs(chunk: string): string {
  return chunk.replace(MATH_CONSTRUCT_RE, (match) => `$${match}$`);
}

/** Wraps bare LaTeX (\frac, x^2, g^{-1}, \mapsto, …) in $...$ so KaTeX renders
 * it, while leaving already-delimited math, tables, and diagram tokens alone. */
function wrapBareMath(text: string): string {
  let result = "";
  let lastIndex = 0;
  for (const match of text.matchAll(PROTECTED_SPAN_RE)) {
    const start = match.index ?? 0;
    result += wrapConstructs(text.slice(lastIndex, start));
    result += match[0];
    lastIndex = start + match[0].length;
  }
  result += wrapConstructs(text.slice(lastIndex));
  return result;
}

// Chemistry/maths OCR leaves literal HTML in the text (C<sub>2</sub>, &rarr;,
// line breaks as <br>). react-markdown drops raw HTML, so we normalise it.
const SUBSCRIPT_MAP: Record<string, string> = {
  "0": "₀", "1": "₁", "2": "₂", "3": "₃", "4": "₄", "5": "₅", "6": "₆",
  "7": "₇", "8": "₈", "9": "₉", "+": "₊", "-": "₋", "=": "₌", "(": "₍",
  ")": "₎", n: "ₙ", x: "ₓ", a: "ₐ", e: "ₑ", o: "ₒ",
};
const SUPERSCRIPT_MAP: Record<string, string> = {
  "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶",
  "7": "⁷", "8": "⁸", "9": "⁹", "+": "⁺", "-": "⁻", "=": "⁼", "(": "⁽",
  ")": "⁾", n: "ⁿ", i: "ⁱ",
};
const HTML_ENTITIES: ReadonlyArray<readonly [RegExp, string]> = [
  [/&rarr;/gi, "→"], [/&larr;/gi, "←"], [/&harr;/gi, "↔"], [/&rArr;/g, "⇒"],
  [/&le;/gi, "≤"], [/&ge;/gi, "≥"], [/&ne;/gi, "≠"], [/&times;/gi, "×"],
  [/&divide;/gi, "÷"], [/&deg;/gi, "°"], [/&plusmn;/gi, "±"], [/&minus;/gi, "−"],
  [/&middot;/gi, "·"], [/&nbsp;/gi, " "], [/&amp;/gi, "&"], [/&lt;/gi, "<"],
  [/&gt;/gi, ">"], [/&quot;/gi, '"'], [/&#176;/g, "°"],
];

// Some previously imported mark schemes were UTF-8 decoded as Windows-1252
// before reaching the rubric seed. Repair only the common visible sequences;
// this keeps source text intact while preventing labels such as "M1 Â·".
const MOJIBAKE_REPLACEMENTS: ReadonlyArray<readonly [RegExp, string]> = [
  [/\u00c2\u00b7/g, "·"],
  [/\u00c2\u00b0/g, "°"],
  [/\u00c2\u00b1/g, "±"],
  [/\u00c2\u00d7/g, "×"],
  [/\u00e2\u0088\u0092/g, "−"],
  [/\u00e2\u0080\u0093/g, "–"],
  [/\u00e2\u0080\u0094/g, "—"],
  [/\u00e2\u0086\u0092/g, "→"],
];

const MARK_CODE_PREFIX_RE = /^\s*([A-Za-z]\d+[A-Za-z]?)\s*(?:[·•:–—-]\s*)?/;
const NUMBER_ONLY_RE = /^[+−-]?\d+(?:\.\d+)?(?:\/\d+)?$/;
const EQUATION_ONLY_RE = /^[A-Za-z][A-Za-z0-9\s()[\]{}^_+\-*/=.,\\]+=[A-Za-z0-9\s()[\]{}^_+\-*/=.,\\]+$/;

function repairMojibake(text: string): string {
  let next = text;
  for (const [pattern, replacement] of MOJIBAKE_REPLACEMENTS) {
    next = next.replace(pattern, replacement);
  }
  return next;
}

function mapScript(inner: string, map: Record<string, string>): string {
  const chars = [...inner];
  if (chars.length > 0 && chars.every((char) => map[char] !== undefined)) {
    return chars.map((char) => map[char]).join("");
  }
  return inner; // not cleanly mappable — drop the tag, keep readable text
}

function normaliseHtml(text: string): string {
  let next = text.replace(/<br\s*\/?>/gi, "\n");
  next = next.replace(/<sub>(.*?)<\/sub>/gi, (_match, inner) => mapScript(inner, SUBSCRIPT_MAP));
  next = next.replace(/<sup>(.*?)<\/sup>/gi, (_match, inner) => mapScript(inner, SUPERSCRIPT_MAP));
  next = next.replace(/<\/?(?:b|i|u|em|strong|span|p)\s*[^>]*>/gi, "");
  for (const [pattern, replacement] of HTML_ENTITIES) {
    next = next.replace(pattern, replacement);
  }
  return next;
}

// Some OCR'd tables lost their |---| separator row, so react-markdown renders
// the pipes as literal text. When a table block's first row has no following
// separator (and a data row follows), insert one so GFM renders the table.
const TABLE_ROW_RE = /^\s*\|.*\|\s*$/;
const TABLE_SEP_RE = /^\s*\|?[\s:|-]*-{2,}[\s:|-]*\|?\s*$/;

function repairTables(text: string): string {
  const lines = text.split(/\r?\n/);
  const out: string[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? "";
    out.push(line);
    const isRow = TABLE_ROW_RE.test(line) && !TABLE_SEP_RE.test(line);
    const prevWasRow = i > 0 && TABLE_ROW_RE.test(lines[i - 1] ?? "");
    const next = lines[i + 1];
    const nextIsRow = next !== undefined && TABLE_ROW_RE.test(next) && !TABLE_SEP_RE.test(next);
    if (isRow && !prevWasRow && nextIsRow) {
      const cols = (line.match(/\|/g)?.length ?? 0) - 1;
      if (cols >= 1) {
        out.push(`|${" --- |".repeat(cols)}`);
      }
    }
  }
  return out.join("\n");
}

const SYMBOL_REPLACEMENTS: ReadonlyArray<readonly [RegExp, string]> = [
  [/\\checkmark/g, "✓"],
  [/\\times/g, "×"],
  [/\\div/g, "÷"],
  [/\\cdot/g, "·"],
  [/\\pm/g, "±"],
  [/\\leq/g, "≤"],
  [/\\geq/g, "≥"],
  [/\\neq/g, "≠"],
  [/\\approx/g, "≈"],
  [/\\rightarrow|\\to/g, "→"],
  [/\^\s*\{?\\circ\}?/g, "°"],
  [/\\circ/g, "°"],
  [/\\degree/g, "°"],
  [/\\angle/g, "∠"],
  [/\\triangle/g, "△"],
  [/\\Delta/g, "Δ"],
  [/\\theta/g, "θ"],
  [/\\alpha/g, "α"],
  [/\\beta/g, "β"],
  [/\\pi\b/g, "π"],
  [/\\%/g, "%"],
  [/\\rule\s*\{[^{}]*\}\s*\{[^{}]*\}/g, "______"],
];

function cleanText(text: string, options: CleanOptions = {}): string {
  let next = normaliseHtml(repairMojibake(text));
  next = next.replace(SPACING_MACRO_RE, " ");
  for (const [pattern, replacement] of SYMBOL_REPLACEMENTS) {
    next = next.replace(pattern, replacement);
  }

  if (options.wrapBareMath) {
    next = repairTables(next);
    next = wrapBareMath(next);
  }

  if (options.stripLeadingQuestionNumber) {
    next = next.replace(LEADING_QUESTION_RE, "");
  }

  if (options.removeDiagramMarkers) {
    next = next.replace(DIAGRAM_MARKER_RE, " ");
  }

  if (options.collapseWhitespace) {
    next = next.replace(/\s+/g, " ");
  }

  next = next.trim();

  if (options.maxLength && next.length > options.maxLength) {
    const clipped = next.slice(0, options.maxLength);
    const lastSpace = clipped.lastIndexOf(" ");
    next = (lastSpace >= 140 ? clipped.slice(0, lastSpace) : clipped).trim();
  }

  return next;
}

export function cleanQuestionTextForRender(text: string): string {
  return cleanText(text, {
    stripLeadingQuestionNumber: true,
    wrapBareMath: true,
  });
}

export function cleanMarkSchemeTextForRender(text: string): string {
  return cleanText(text, { wrapBareMath: true });
}

/**
 * Splits a seeded Cambridge/Edexcel rubric line into its familiar mark code
 * and a display-ready criterion. The original label remains editable and is
 * never rewritten; this is presentation-only.
 */
export function formatMarkSchemeCriterion(label: string, markCode?: string | null): {
  markCode: string | null;
  text: string;
} {
  const cleaned = cleanMarkSchemeTextForRender(label);
  const prefix = cleaned.match(MARK_CODE_PREFIX_RE);
  const resolvedCode = markCode?.trim() || prefix?.[1] || null;
  let text = resolvedCode && prefix ? cleaned.slice(prefix[0].length).trim() : cleaned;

  // A short number or equation is much clearer typeset than as OCR text. Do
  // not wrap prose, tables, or already-delimited LaTeX.
  const mathCandidate = text.replace(/[.,;:]+$/, "").trim();
  if (!text.includes("$") && (NUMBER_ONLY_RE.test(mathCandidate) || EQUATION_ONLY_RE.test(mathCandidate))) {
    text = `$${mathCandidate}$`;
  }

  return { markCode: resolvedCode, text };
}

export function buildQuestionCardPreview(text: string): string {
  return cleanText(text, {
    stripLeadingQuestionNumber: true,
    removeDiagramMarkers: true,
    collapseWhitespace: true,
    maxLength: PREVIEW_MAX_LENGTH,
  });
}

export function formatQuestionSourceLabel(input: {
  label: string;
  year?: string | null;
  session?: string | null;
}): string {
  // Provenance (year/session/board) is never surfaced — the library is presented
  // as our own content. Only a neutral question label is shown.
  return input.label.trim() || "Question";
}
