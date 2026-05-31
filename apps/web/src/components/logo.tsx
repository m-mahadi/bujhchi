export function Logo({ size = 18, color = "var(--ink)" }: { size?: number; color?: string }) {
  return (
    <div className="logo-mark" style={{ gap: 8 }}>
      <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
        <path
          d="M 5 4 L 5 20 M 5 12 Q 14 12 14 4 M 5 12 Q 16 12 17 19"
          stroke={color}
          strokeWidth="1.6"
          fill="none"
          strokeLinecap="round"
        />
        <circle cx="19.5" cy="5" r="1.2" fill={color} />
      </svg>
      <span className="logo-wordmark" style={{ fontSize: size, color }}>
        Bujhchi
      </span>
    </div>
  );
}
