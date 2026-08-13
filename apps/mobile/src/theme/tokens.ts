// Bujhchi mobile design tokens — student (dark) surface.
//
// These hex values are the sRGB conversions of the oklch tokens in
// `ui/tokens-mobile.css` (`.mob.dark`). React Native cannot parse `oklch()`,
// so the palette is pre-converted here. Keep in sync with the design source.

import { Platform } from "react-native";

export const colors = {
  // Deep warm-neutral background with three layered surface shades.
  bg: "#0c0a08",
  bg2: "#141210",
  surface: "#1b1815",
  surface2: "#24211d",
  surface3: "#2d2a25",
  hairline: "#2a2723",
  hairlineStrong: "#3f3b36",

  // Text: high-contrast primary, stepped secondary/tertiary/faint.
  ink: "#f6f4f0",
  ink2: "#c9c6c1",
  ink3: "#999692",
  ink4: "#6b6864",

  // One confident accent: warm amber gold, used intentionally.
  accent: "#e6bc7a",
  accent2: "#f0cf96",
  accentSoft: "#3a2e1d",

  // Semantic tones: harmonious, desaturated, instantly readable.
  clay: "#b86b60",
  claySoft: "#3d2622",
  sage: "#6a9b75",
  sageSoft: "#233425",
  straw: "#c4a56d",
  strawSoft: "#3d3220",
} as const;

// ── Gallery palette (the redesign) ─────────────────────────────────
//
// The Paper spec ("Bujhchi — UI", page "Components") replaces the dark/warm-gold
// student theme above with a light gallery direction: grey plinth cards on a
// white wall, black pill CTAs, one cobalt moment per screen. These are the
// literal `--g-*` token values from that file — mirrored in `ui/tokens.css`.
//
// Added alongside `colors` while screens are refitted one at a time; `colors` is
// deleted only once nothing imports it.
export const gallery = {
  wall: "#FFFFFF",
  plinth: "#F2F2F1",
  plinth2: "#E8E8E6",
  hair: "#E2E2DF",

  ink: "#111111",
  ink2: "#6E6E6E",
  // ponytail: spec value, but 2.6:1 on the wall — only for decorative rules,
  // never for text. Small/muted copy uses ink2 (5.3:1).
  ink3: "#9B9B98",

  cobalt: "#1B47C4",
  cobaltSoft: "#E8ECFB",
  clay: "#9A3B2A",
  claySoft: "#F8EAE6",

  // On a black (ink) card.
  onInk: "#FFFFFF",
  onInkMuted: "#8F8F8F",
  onInkTrack: "#3A3A38",
} as const;

export const galleryRadius = { row: 14, card: 20, pill: 999 } as const;

export const spacing = {
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
} as const;

export const radius = {
  sm: 8,
  row: 10,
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
