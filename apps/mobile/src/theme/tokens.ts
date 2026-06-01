// Bujhchi mobile design tokens — student (dark) surface.
//
// These hex values are the sRGB conversions of the oklch tokens in
// `ui/tokens-mobile.css` (`.mob.dark`). React Native cannot parse `oklch()`,
// so the palette is pre-converted here. Keep in sync with the design source.

export const colors = {
  bg: "#0f0d09",
  bg2: "#181612",
  surface: "#1d1a16",
  surface2: "#26241f",
  hairline: "#302d29",
  hairlineStrong: "#4b4742",

  ink: "#f7f5f1",
  ink2: "#c0bdb9",
  ink3: "#898681",
  ink4: "#5a5853",

  accent: "#e1b671",
  accent2: "#f5c984",
  accentSoft: "#463518",

  clay: "#ae6259",
  claySoft: "#492924",
  sage: "#56805f",
  sageSoft: "#1f3423",
  straw: "#ac8d58",
  strawSoft: "#463518",
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
} as const;

export const radius = {
  row: 12,
  card: 14,
  pill: 999,
} as const;

export const touchTarget = 44;
