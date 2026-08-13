export function Logo({ size = 18, color = "var(--ink)" }: { size?: number; color?: string }) {
  return (
    <div className="logo-mark" style={{ gap: 8 }}>
      {/* "Question, resolved" — a question mark whose dot became a tick (বুঝছি!). */}
      <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden="true">
        <path
          d="M36 32 C36 18 62 16 65 29 C67 39 54 41 51 51"
          fill="none"
          stroke={color}
          strokeWidth="10"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M38 68 L48 78 L68 52"
          fill="none"
          stroke={color}
          strokeWidth="10"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span className="logo-wordmark" style={{ fontSize: size, color }}>
        Bujhchi
      </span>
    </div>
  );
}
