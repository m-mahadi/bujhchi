import type { CSSProperties, ReactNode } from "react";
import ReactMarkdown from "react-markdown";
import rehypeKatex from "rehype-katex";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";

import styles from "./math-text.module.css";

type Props = {
  text: string;
  clamp?: number;
};

type ContentSegment =
  | { kind: "markdown"; value: string }
  | { kind: "diagram"; key: string };

const DIAGRAM_TOKEN = /\[diagram:[^\]]*]/gi;

function splitContent(text: string): ContentSegment[] {
  const parts: ContentSegment[] = [];
  let lastIndex = 0;

  for (const match of text.matchAll(DIAGRAM_TOKEN)) {
    const start = match.index ?? 0;
    if (start > lastIndex) {
      parts.push({ kind: "markdown", value: text.slice(lastIndex, start) });
    }
    parts.push({ kind: "diagram", key: `${start}` });
    lastIndex = start + match[0].length;
  }

  if (lastIndex < text.length || parts.length === 0) {
    parts.push({ kind: "markdown", value: text.slice(lastIndex) });
  }

  return parts.filter((part) => part.kind === "diagram" || part.value.trim().length > 0);
}

const CLAMPED_COMPONENTS = {
  p: ({ children }: { children?: ReactNode }) => (
    <span className={styles.inlineParagraph}>{children}</span>
  ),
  ul: ({ children }: { children?: ReactNode }) => (
    <span className={styles.inlineParagraph}>{children}</span>
  ),
  ol: ({ children }: { children?: ReactNode }) => (
    <span className={styles.inlineParagraph}>{children}</span>
  ),
  li: ({ children }: { children?: ReactNode }) => (
    <span className={styles.inlineListItem}>{children}</span>
  ),
};

const BLOCK_COMPONENTS = {
  p: ({ children }: { children?: ReactNode }) => (
    <p className={styles.paragraph}>{children}</p>
  ),
  ul: ({ children }: { children?: ReactNode }) => <ul className={styles.list}>{children}</ul>,
  ol: ({ children }: { children?: ReactNode }) => <ol className={styles.list}>{children}</ol>,
};

export function MathText({ text, clamp }: Props) {
  const isClamped = typeof clamp === "number" && clamp > 0;
  const style = isClamped
    ? ({ ["--math-clamp" as string]: String(clamp) } as CSSProperties)
    : undefined;
  const content = splitContent(text);

  return (
    <div
      className={`${styles.root} ${isClamped ? styles.clampedRoot : styles.blockRoot}`}
      style={style}
    >
      {content.map((segment, index) => {
        if (segment.kind === "diagram") {
          return (
            <span
              key={segment.key}
              className={isClamped ? styles.diagramPill : `${styles.diagramPill} ${styles.blockDiagramPill}`}
            >
              [diagram]
            </span>
          );
        }

        return (
          <div
            key={`segment-${index}`}
            className={isClamped ? styles.inlineSegment : styles.blockSegment}
          >
            <ReactMarkdown
              remarkPlugins={[remarkGfm, remarkMath]}
              rehypePlugins={[[rehypeKatex, { throwOnError: false, strict: "ignore" }]]}
              components={isClamped ? CLAMPED_COMPONENTS : BLOCK_COMPONENTS}
            >
              {segment.value}
            </ReactMarkdown>
          </div>
        );
      })}
    </div>
  );
}
