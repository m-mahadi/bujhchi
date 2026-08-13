// Bujhchi mobile design system — RN translation of `ui/shared-mobile.jsx`.
//
// These are the shipping components every student screen composes from. They
// realize the dark mobile tokens (`src/theme/tokens.ts`, derived from
// `ui/tokens-mobile.css .mob.dark`). No native dependencies: the score ring and
// charts from the mockups are rendered with plain Views so the app stays
// asset/native-free and the APK rebuild is a pure JS change.

import type { ReactNode } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  StatusBar,
  Text,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from "react-native";

import {
  colors,
  fonts,
  radius,
  spacing,
  touchTarget,
  toneFg,
  toneSoft,
  type Tone,
} from "../theme/tokens";

const TOP_INSET = Platform.OS === "android" ? StatusBar.currentHeight ?? 48 : 48; // core SafeAreaView has no Android status-bar inset

// ── Text ───────────────────────────────────────────────────────────
type TextProps = {
  children: ReactNode;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
};

export function Serif({ children, style, numberOfLines }: TextProps) {
  return (
    <Text numberOfLines={numberOfLines} style={[text.serif, style]}>
      {children}
    </Text>
  );
}

export function Body({ children, style, numberOfLines }: TextProps) {
  return (
    <Text numberOfLines={numberOfLines} style={[text.body, style]}>
      {children}
    </Text>
  );
}

export function Muted({ children, style, numberOfLines }: TextProps) {
  return (
    <Text numberOfLines={numberOfLines} style={[text.muted, style]}>
      {children}
    </Text>
  );
}

export function Mono({ children, style, numberOfLines }: TextProps) {
  return (
    <Text numberOfLines={numberOfLines} style={[text.mono, style]}>
      {children}
    </Text>
  );
}

export function Kicker({ children, style }: TextProps) {
  return <Text style={[text.kicker, style]}>{children}</Text>;
}

// ── Screen ─────────────────────────────────────────────────────────
export function Screen({
  children,
  scroll = true,
  contentStyle,
  refreshing = false,
  onRefresh,
  keyboardAvoiding = false,
}: {
  children: ReactNode;
  scroll?: boolean;
  contentStyle?: StyleProp<ViewStyle>;
  refreshing?: boolean;
  onRefresh?: () => void;
  keyboardAvoiding?: boolean;
}) {
  const content = !scroll ? (
    <View style={[screen.root, contentStyle]}>{children}</View>
  ) : (
    <View style={screen.root}>
      <ScrollView
        contentContainerStyle={[screen.scrollContent, contentStyle]}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          onRefresh ? (
            <RefreshControl
              refreshing={refreshing}
              tintColor={colors.accent}
              onRefresh={onRefresh}
            />
          ) : undefined
        }
        showsVerticalScrollIndicator={false}
      >
        {children}
      </ScrollView>
    </View>
  );

  if (keyboardAvoiding) {
    return (
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={screen.root}
      >
        {content}
      </KeyboardAvoidingView>
    );
  }

  return content;
}

export function ListGroup({ children }: { children: ReactNode }) {
  return <View style={list.group}>{children}</View>;
}

export function ListRow({
  label,
  sub,
  leading,
  trailing,
  onPress,
  onLongPress,
  chevron = true,
  danger = false,
  last = false,
  disabled = false,
}: {
  label: string;
  sub?: string;
  leading?: ReactNode;
  trailing?: ReactNode;
  onPress?: () => void;
  onLongPress?: () => void;
  chevron?: boolean;
  danger?: boolean;
  last?: boolean;
  disabled?: boolean;
}) {
  const inner = (
    <>
      {leading ? <View style={list.leading}>{leading}</View> : null}
      <View style={list.rowText}>
        <Text style={[list.label, danger && { color: colors.clay }]}>{label}</Text>
        {sub ? <Text style={list.sub}>{sub}</Text> : null}
      </View>
      {trailing}
      {chevron ? <Text style={list.chevron}>›</Text> : null}
    </>
  );
  if (onPress || onLongPress) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={onPress}
        onLongPress={onLongPress}
        style={({ pressed }) => [list.row, !last && list.rowBorder, disabled && btn.disabled, pressed && !disabled && pressedStyle]}
      >
        {inner}
      </Pressable>
    );
  }
  return <View style={[list.row, !last && list.rowBorder, disabled && btn.disabled]}>{inner}</View>;
}

// ── NavBar ─────────────────────────────────────────────────────────
export function NavBar({
  title,
  subtitle,
  large = true,
  onBack,
  backLabel = "Back",
  leading,
  trailing,
}: {
  title?: string;
  subtitle?: string;
  large?: boolean;
  onBack?: () => void;
  backLabel?: string;
  leading?: ReactNode;
  trailing?: ReactNode;
}) {
  return (
    <View style={nav.wrap}>
      <View style={nav.row}>
        <View style={nav.side}>
          {onBack ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={backLabel}
              onPress={onBack}
              hitSlop={8}
              style={({ pressed }) => [nav.backTarget, pressed && pressedStyle]}
            >
              <Text style={nav.back}>‹ {backLabel}</Text>
            </Pressable>
          ) : (
            leading
          )}
        </View>
        <View style={nav.trailing}>{trailing}</View>
      </View>
      {large && title ? (
        <View style={nav.titleBlock}>
          <Serif style={nav.title}>{title}</Serif>
          {subtitle ? <Muted style={nav.subtitle}>{subtitle}</Muted> : null}
        </View>
      ) : null}
    </View>
  );
}

// ── Bottom tabs ───────────────────────────────────────────────────
export function MobileTabBar<T extends string>({
  tabs,
  activeTab,
  onSelect,
}: {
  tabs: ReadonlyArray<{ key: T; label: string; icon: string }>;
  activeTab: T;
  onSelect: (tab: T) => void;
}) {
  return (
    <View accessibilityRole="tablist" style={tabsStyle.bar}>
      {tabs.map((tab) => {
        const selected = tab.key === activeTab;
        return (
          <Pressable
            key={tab.key}
            accessibilityRole="tab"
            accessibilityLabel={tab.label}
            accessibilityState={{ selected }}
            onPress={() => onSelect(tab.key)}
            style={({ pressed }) => [tabsStyle.tab, pressed && pressedStyle]}
          >
            <View style={[tabsStyle.icon, selected && tabsStyle.iconSelected]}>
              <Text style={[tabsStyle.glyph, selected && tabsStyle.glyphSelected]}>{tab.icon}</Text>
            </View>
            <Text style={[tabsStyle.label, selected && tabsStyle.labelSelected]}>{tab.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

// ── Chip ───────────────────────────────────────────────────────────
export function Chip({
  children,
  tone = "ink",
  ghost = false,
  style,
}: {
  children: ReactNode;
  tone?: Tone;
  ghost?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View
      style={[
        chip.base,
        ghost
          ? chip.ghost
          : { backgroundColor: toneSoft[tone] },
        style,
      ]}
    >
      <Text style={[chip.text, { color: ghost ? colors.ink3 : toneFg[tone] }]}>{children}</Text>
    </View>
  );
}

// ── Card ───────────────────────────────────────────────────────────
export function Card({
  children,
  style,
  onPress,
  onLongPress,
  accessibilityHint,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
  onLongPress?: () => void;
  accessibilityHint?: string;
}) {
  if (onPress || onLongPress) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityHint={accessibilityHint}
        onPress={onPress}
        onLongPress={onLongPress}
        style={({ pressed }) => [card.base, style, pressed && pressedStyle]}
      >
        {children}
      </Pressable>
    );
  }
  return <View style={[card.base, style]}>{children}</View>;
}

// ── Button ─────────────────────────────────────────────────────────
type ButtonKind = "accent" | "ghost" | "plain" | "soft" | "ink" | "danger";

export function Button({
  title,
  onPress,
  kind = "accent",
  full = false,
  disabled = false,
  loading = false,
  size = "md",
  style,
  leading,
}: {
  title: string;
  onPress?: () => void;
  kind?: ButtonKind;
  full?: boolean;
  disabled?: boolean;
  loading?: boolean;
  size?: "sm" | "md";
  style?: StyleProp<ViewStyle>;
  leading?: ReactNode;
}) {
  const palette = BUTTON_PALETTE[kind];
  const isDisabled = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: isDisabled }}
      disabled={isDisabled}
      onPress={onPress}
      style={({ pressed }) => [
        btn.base,
        size === "sm" ? btn.sm : btn.md,
        { backgroundColor: palette.bg, borderColor: palette.border },
        full && btn.full,
        isDisabled && btn.disabled,
        pressed && !isDisabled && pressedStyle,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={palette.fg} />
      ) : (
        <>
          {leading}
          <Text style={[btn.text, size === "sm" && btn.textSm, { color: palette.fg }]}>{title}</Text>
        </>
      )}
    </Pressable>
  );
}

const BUTTON_PALETTE: Record<ButtonKind, { bg: string; fg: string; border: string }> = {
  accent: { bg: colors.accent, fg: colors.bg, border: colors.accent },
  ink: { bg: colors.ink, fg: colors.bg, border: colors.ink },
  ghost: { bg: "transparent", fg: colors.ink, border: colors.hairlineStrong },
  plain: { bg: "transparent", fg: colors.accent, border: "transparent" },
  soft: { bg: colors.accentSoft, fg: colors.accent, border: "transparent" },
  danger: { bg: colors.claySoft, fg: colors.clay, border: "transparent" },
};

// ── Section / group headers ────────────────────────────────────────
export function GroupHeader({
  children,
  action,
  onAction,
}: {
  children: ReactNode;
  action?: string;
  onAction?: () => void;
}) {
  return (
    <View style={section.groupHeader}>
      <Text style={section.groupHeaderText}>{children}</Text>
      {action ? (
        <Pressable accessibilityRole="button" onPress={onAction} hitSlop={8}>
          <Text style={section.action}>{action}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function SectionHeader({
  kicker,
  title,
  action,
  onAction,
}: {
  kicker?: string;
  title: string;
  action?: string;
  onAction?: () => void;
}) {
  return (
    <View style={section.row}>
      <View style={section.titleCol}>
        {kicker ? <Kicker>{kicker}</Kicker> : null}
        <Serif style={section.title}>{title}</Serif>
      </View>
      {action ? (
        <Pressable accessibilityRole="button" onPress={onAction} hitSlop={8}>
          <Text style={section.action}>{action}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

// ── Initials avatar ────────────────────────────────────────────────
export function Initials({
  name,
  size = 36,
  tone = "ink",
  bg,
  fg,
}: {
  name: string;
  size?: number;
  tone?: Tone;
  /** Palette overrides, for screens already refitted to the gallery palette. */
  bg?: string;
  fg?: string;
}) {
  const parts = name.trim().split(/\s+/);
  const letters = ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "?";
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: radius.pill,
        backgroundColor: bg ?? toneSoft[tone],
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Text style={{ color: fg ?? toneFg[tone], fontSize: size * 0.38, fontWeight: "600" }}>{letters}</Text>
    </View>
  );
}

// ── Mark badge ─────────────────────────────────────────────────────
export function MarkBadge({
  value,
  max,
  size = 56,
  tone = "ink",
}: {
  value: number | string;
  max: number | string;
  size?: number;
  tone?: Tone;
}) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: radius.pill,
        borderWidth: 1.5,
        borderColor: colors.hairlineStrong,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Text style={{ color: toneFg[tone], fontFamily: fonts.serif, fontSize: size * 0.34, fontWeight: "600" }}>
        {value}
      </Text>
      <Text style={{ color: colors.ink3, fontFamily: fonts.mono, fontSize: size * 0.16 }}>/ {max}</Text>
    </View>
  );
}

// ── Score ring (View-based approximation of the SVG ring) ──────────
export function Ring({
  value,
  max,
  size = 96,
  tone = "accent",
  caption,
}: {
  value: number;
  max: number;
  size?: number;
  tone?: Tone;
  caption?: string;
}) {
  const pct = max > 0 ? Math.round((value / max) * 100) : 0;
  return (
    <View style={{ width: size, alignItems: "center" }}>
      <View
        style={{
          width: size,
          height: size,
          borderRadius: radius.pill,
          borderWidth: 6,
          borderColor: toneFg[tone],
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Text style={{ color: colors.ink, fontFamily: fonts.serif, fontSize: size * 0.26, fontWeight: "600" }}>
          {value}
        </Text>
        <Text style={{ color: colors.ink3, fontFamily: fonts.mono, fontSize: size * 0.13 }}>/ {max}</Text>
      </View>
      <Muted style={{ marginTop: 6, fontSize: 11 }}>{caption ?? `${pct}%`}</Muted>
    </View>
  );
}

// ── Progress bar (segmented) ───────────────────────────────────────
export function ProgressBar({
  done,
  total,
}: {
  done: number;
  total: number;
}) {
  return (
    <View style={progress.row}>
      {Array.from({ length: total }).map((_, i) => (
        <View
          key={i}
          style={[progress.seg, i < done && { backgroundColor: colors.accent }]}
        />
      ))}
    </View>
  );
}

// ── Banner ─────────────────────────────────────────────────────────
export function Banner({
  tone = "accent",
  title,
  body,
  children,
}: {
  tone?: Tone;
  title: string;
  body?: string;
  children?: ReactNode;
}) {
  return (
    <View style={[banner.wrap, { borderLeftColor: toneFg[tone] }]}>
      <Text style={banner.title}>{title}</Text>
      {body ? <Body style={banner.body}>{body}</Body> : null}
      {children}
    </View>
  );
}

// ── Divider ────────────────────────────────────────────────────────
export function Divider({ style }: { style?: StyleProp<ViewStyle> }) {
  return <View style={[{ height: 1, backgroundColor: colors.hairline }, style]} />;
}

// ── Bottom sheet ───────────────────────────────────────────────────
export function Sheet({
  visible,
  onClose,
  children,
  style,
  handleStyle,
}: {
  visible: boolean;
  onClose: () => void;
  children: ReactNode;
  /** Surface override, for screens already refitted to the gallery palette. */
  style?: StyleProp<ViewStyle>;
  handleStyle?: StyleProp<ViewStyle>;
}) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={sheet.scrim} onPress={onClose} />
      <View style={[sheet.body, style]}>
        <View style={[sheet.handle, handleStyle]} />
        {children}
      </View>
    </Modal>
  );
}

// ── Empty / error / loading helpers ────────────────────────────────
export function Centered({ children }: { children: ReactNode }) {
  return <View style={misc.center}>{children}</View>;
}

export function Loading() {
  return (
    <Centered>
      <ActivityIndicator size="large" color={colors.accent} />
    </Centered>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <Centered>
      <Body style={misc.errorText}>{message}</Body>
      {onRetry ? <Button title="Try again" kind="soft" onPress={onRetry} /> : null}
    </Centered>
  );
}

const pressedStyle: ViewStyle = { opacity: 0.75 };

const text = StyleSheet.create({
  serif: { color: colors.ink, fontFamily: fonts.serif, fontSize: 17, fontWeight: "500", lineHeight: 23 },
  body: { color: colors.ink2, fontSize: 15, lineHeight: 23 },
  muted: { color: colors.ink3, fontSize: 13, lineHeight: 19 },
  mono: { color: colors.ink3, fontFamily: fonts.mono, fontSize: 12 },
  kicker: {
    color: colors.ink3,
    fontSize: 10,
    fontWeight: "600",
    letterSpacing: 1,
    textTransform: "uppercase",
  },
});

const screen = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  scrollContent: { paddingBottom: spacing.xxl, flexGrow: 1 },
});

const nav = StyleSheet.create({
  wrap: { paddingTop: TOP_INSET, paddingHorizontal: spacing.lg, paddingBottom: spacing.md, gap: spacing.sm },
  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", minHeight: 32 },
  side: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
  trailing: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  backTarget: { minHeight: touchTarget, justifyContent: "center" },
  back: { color: colors.accent, fontSize: 16, fontWeight: "500" },
  titleBlock: { gap: spacing.xs },
  title: { fontSize: 26, fontWeight: "600", lineHeight: 31 },
  subtitle: { fontSize: 13 },
});

const tabsStyle = StyleSheet.create({
  bar: {
    flexDirection: "row",
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.hairline,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xl,
    paddingHorizontal: spacing.xs,
  },
  tab: {
    flex: 1,
    minHeight: 52,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xs,
  },
  icon: {
    minWidth: 34,
    height: 24,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
  },
  iconSelected: { backgroundColor: colors.accentSoft },
  glyph: { color: colors.ink3, fontSize: 12, fontWeight: "700" },
  glyphSelected: { color: colors.accent },
  label: { color: colors.ink3, fontSize: 10, fontWeight: "500" },
  labelSelected: { color: colors.ink, fontWeight: "600" },
});

const chip = StyleSheet.create({
  base: {
    alignSelf: "flex-start",
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 5,
    minHeight: 24,
    justifyContent: "center",
  },
  ghost: { backgroundColor: "transparent", borderWidth: 1, borderColor: colors.hairlineStrong },
  text: { fontSize: 11, fontWeight: "600" },
});

const card = StyleSheet.create({
  base: {
    backgroundColor: colors.surface,
    borderColor: colors.hairline,
    borderRadius: radius.card,
    borderWidth: 1,
    padding: spacing.lg,
    gap: spacing.sm,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.18,
    shadowRadius: 10,
    elevation: 4,
  },
});

const btn = StyleSheet.create({
  base: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    borderRadius: radius.row,
    borderWidth: 1,
  },
  md: { minHeight: 48, paddingHorizontal: spacing.xl },
  sm: { minHeight: 36, paddingHorizontal: spacing.lg },
  full: { alignSelf: "stretch" },
  disabled: { opacity: 0.4 },
  text: { fontSize: 15, fontWeight: "600" },
  textSm: { fontSize: 13 },
});

const list = StyleSheet.create({
  group: {
    backgroundColor: colors.surface,
    borderColor: colors.hairline,
    borderWidth: 1,
    borderRadius: radius.card,
    overflow: "hidden",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    minHeight: 54,
  },
  rowBorder: { borderBottomWidth: 1, borderBottomColor: colors.hairline },
  leading: { flexShrink: 0 },
  rowText: { flex: 1, gap: spacing.xs },
  label: { color: colors.ink, fontSize: 15, fontWeight: "500" },
  sub: { color: colors.ink3, fontSize: 12, lineHeight: 17 },
  chevron: { color: colors.ink4, fontSize: 18 },
});

const section = StyleSheet.create({
  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end", marginBottom: spacing.md },
  titleCol: { gap: spacing.xs },
  title: { fontSize: 16, fontWeight: "600" },
  action: { color: colors.accent, fontSize: 13, fontWeight: "500" },
  groupHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: spacing.xs,
    paddingBottom: spacing.sm,
  },
  groupHeaderText: {
    color: colors.ink3,
    fontSize: 11,
    fontWeight: "600",
    letterSpacing: 1,
    textTransform: "uppercase",
  },
});

const progress = StyleSheet.create({
  row: { flexDirection: "row", gap: spacing.xs },
  seg: { flex: 1, height: 4, borderRadius: radius.pill, backgroundColor: colors.surface2 },
});

const banner = StyleSheet.create({
  wrap: {
    backgroundColor: colors.surface,
    borderLeftWidth: 2,
    borderRadius: radius.row,
    padding: spacing.lg,
    gap: spacing.xs,
  },
  title: { color: colors.ink, fontSize: 14, fontWeight: "600" },
  body: { fontSize: 13, lineHeight: 20 },
});

const sheet = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: "rgba(0,0,0,0.65)" },
  body: {
    backgroundColor: colors.surface2,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.md,
    paddingBottom: 32,
    gap: spacing.lg,
  },
  handle: {
    alignSelf: "center",
    width: 36,
    height: 4,
    borderRadius: radius.pill,
    backgroundColor: colors.hairlineStrong,
    marginBottom: spacing.sm,
  },
});

const misc = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.md,
    paddingHorizontal: spacing.xl,
    paddingVertical: 48,
  },
  errorText: { textAlign: "center", lineHeight: 22 },
});
