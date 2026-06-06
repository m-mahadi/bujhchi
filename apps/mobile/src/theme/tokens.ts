// Bujhchi mobile design tokens — student (dark) surface.
//
// These hex values are the sRGB conversions of the oklch tokens in
// `ui/tokens-mobile.css` (`.mob.dark`). React Native cannot parse `oklch()`,
// so the palette is pre-converted here. Keep in sync with the design source.

import { Platform } from "react-native";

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
  sheet: 24,
  pill: 999,
} as const;

export const touchTarget = 44;

// Platform-aware font families. The mockups use Source Serif 4 / IBM Plex Sans /
// IBM Plex Mono; those are not bundled (keeping the app asset-free so the APK
// rebuild stays a pure JS change), so we map to the closest built-in faces per
// platform. `sans: undefined` lets each OS use its own system UI font.
export const fonts = {
  sans: Platform.select({ ios: undefined, android: undefined, default: undefined }),
  serif: Platform.select({ ios: "Georgia", android: "serif", default: "serif" }),
  mono: Platform.select({ ios: "Menlo", android: "monospace", default: "monospace" }),
} as const;

export type Tone = "ink" | "accent" | "clay" | "sage" | "straw";

/** Foreground colour for a semantic tone (text / icon). */
export const toneFg: Record<Tone, string> = {
  ink: colors.ink2,
  accent: colors.accent,
  clay: colors.clay,
  sage: colors.sage,
  straw: colors.straw,
};

/** Soft background fill for a semantic tone (chip / avatar). */
export const toneSoft: Record<Tone, string> = {
  ink: colors.surface2,
  accent: colors.accentSoft,
  clay: colors.claySoft,
  sage: colors.sageSoft,
  straw: colors.strawSoft,
};
