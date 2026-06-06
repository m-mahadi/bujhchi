import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Body, Button, Chip, Muted, NavBar, Screen, Serif } from "../components/ui";
import { useNav, type ScreenProps } from "../navigation/Navigator";
import { PREVIEW_PACKS } from "../lib/preview/fixtures";
import { colors, fonts, radius, spacing } from "../theme/tokens";

export function PaywallScreen(_props: ScreenProps) {
  const nav = useNav();
  const [pick, setPick] = useState(1);
  const chosen = PREVIEW_PACKS[pick]!;

  return (
    <Screen>
      <NavBar onBack={() => nav.goBack()} backLabel="" />
      <View style={styles.body}>
        <Chip tone="ink">Sample pricing</Chip>
        <Serif style={styles.title}>Upload a paper. Get marked instantly.</Serif>
        <Body style={styles.lede}>One paper = one unlock. Once unlocked it's yours forever for revision.</Body>

        <View style={styles.packs}>
          {PREVIEW_PACKS.map((p, i) => {
            const on = i === pick;
            return (
              <Pressable
                key={i}
                onPress={() => setPick(i)}
                style={[styles.pack, on ? styles.packOn : styles.packOff]}
              >
                {p.popular ? <Text style={styles.popular}>{p.label.toUpperCase()}</Text> : null}
                <View style={styles.packRow}>
                  <View style={styles.gap2}>
                    <Text style={styles.packPapers}>{p.papers} papers</Text>
                    <Text style={styles.packPer}>৳ {p.per} / paper</Text>
                  </View>
                  <Text style={styles.packPrice}>৳ {p.price}</Text>
                </View>
              </Pressable>
            );
          })}
        </View>

        <Button title={`Buy ${chosen.papers} papers · ৳ ${chosen.price}`} full onPress={() => nav.navigate("PaperSetup")} />
        <Button title="Send to a parent to pay" kind="ghost" full onPress={() => nav.goBack()} />

        <Muted style={styles.fine}>
          Unused papers expire 30 days after purchase. Started papers are yours forever. Checkout is wired through the
          payments backend (SSLCOMMERZ) — pricing shown here is sample.
        </Muted>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: spacing.xl, gap: spacing.lg },
  title: { fontSize: 26, fontWeight: "600", lineHeight: 31 },
  lede: { fontSize: 14, lineHeight: 21 },
  packs: { gap: spacing.md, marginTop: spacing.xs },
  pack: { borderRadius: radius.card, padding: spacing.lg, borderWidth: 1 },
  packOn: { backgroundColor: colors.surface, borderColor: colors.accent, borderWidth: 1.5 },
  packOff: { backgroundColor: colors.bg2, borderColor: colors.hairline },
  popular: {
    position: "absolute",
    top: -8,
    left: 16,
    paddingHorizontal: 8,
    paddingVertical: 2,
    backgroundColor: colors.accent,
    color: colors.bg,
    borderRadius: radius.pill,
    fontSize: 9,
    fontWeight: "700",
    letterSpacing: 0.5,
    overflow: "hidden",
  },
  packRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" },
  gap2: { gap: 2 },
  packPapers: { color: colors.ink, fontFamily: fonts.serif, fontSize: 22, fontWeight: "600" },
  packPer: { color: colors.ink3, fontFamily: fonts.mono, fontSize: 11 },
  packPrice: { color: colors.accent, fontFamily: fonts.serif, fontSize: 22, fontWeight: "600" },
  fine: { textAlign: "center", lineHeight: 18 },
});
