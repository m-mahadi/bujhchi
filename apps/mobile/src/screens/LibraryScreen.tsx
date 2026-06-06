import { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Card, Chip, GroupHeader, MarkBadge, Muted, NavBar, Screen, Serif } from "../components/ui";
import { useNav, type ScreenProps } from "../navigation/Navigator";
import { PREVIEW_LIBRARY } from "../lib/preview/fixtures";
import { colors, fonts, spacing } from "../theme/tokens";

const FILTERS = ["All", "Physics", "Maths"] as const;

export function LibraryScreen(_props: ScreenProps) {
  const nav = useNav();
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("All");

  const papers = useMemo(
    () => (filter === "All" ? PREVIEW_LIBRARY : PREVIEW_LIBRARY.filter((p) => p.subject === filter)),
    [filter],
  );

  return (
    <Screen>
      <NavBar title="Library" subtitle="Your unlocked papers · sample" />
      <View style={styles.body}>
        <View style={styles.seg}>
          {FILTERS.map((f) => {
            const on = f === filter;
            return (
              <Pressable key={f} onPress={() => setFilter(f)} style={[styles.segItem, on && styles.segItemOn]}>
                <Text style={[styles.segText, on && styles.segTextOn]}>{f}</Text>
              </Pressable>
            );
          })}
        </View>

        <GroupHeader>{papers.length} papers</GroupHeader>
        <View style={styles.list}>
          {papers.map((p) => {
            const completed = p.state === "Completed";
            return (
              <Card
                key={p.ref}
                onPress={() =>
                  completed
                    ? nav.navigate("SelfPracticeResult", { preview: true, label: p.ref })
                    : nav.navigate("SelfPracticeSession", { preview: true, label: p.ref })
                }
              >
                <View style={styles.row}>
                  {p.marks ? (
                    <MarkBadge value={p.marks.split("/")[0]!} max={p.marks.split("/")[1]!} tone={p.tone} size={48} />
                  ) : (
                    <View style={styles.qp}>
                      <Text style={styles.qpText}>QP</Text>
                    </View>
                  )}
                  <View style={styles.rowText}>
                    <Text style={styles.ref}>{p.ref}</Text>
                    <Muted>{p.state} · {p.when}</Muted>
                  </View>
                  <Text style={styles.cta}>{completed ? "Review ›" : "Open ›"}</Text>
                </View>
                {p.trial ? <Chip tone="ink">Trial</Chip> : null}
              </Card>
            );
          })}
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: spacing.lg, gap: spacing.md },
  seg: {
    flexDirection: "row",
    backgroundColor: colors.surface2,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.hairline,
    padding: 3,
  },
  segItem: { flex: 1, alignItems: "center", paddingVertical: spacing.sm, borderRadius: 8 },
  segItemOn: { backgroundColor: colors.surface },
  segText: { color: colors.ink2, fontSize: 13 },
  segTextOn: { color: colors.ink, fontWeight: "600" },
  list: { gap: spacing.md },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  rowText: { flex: 1, gap: 2 },
  ref: { color: colors.ink, fontFamily: fonts.mono, fontSize: 12 },
  cta: { color: colors.accent, fontSize: 12, fontWeight: "600" },
  qp: {
    width: 48,
    height: 60,
    borderRadius: 4,
    backgroundColor: colors.bg2,
    borderWidth: 1,
    borderColor: colors.hairline,
    alignItems: "center",
    justifyContent: "center",
  },
  qpText: { color: colors.ink3, fontFamily: fonts.mono, fontSize: 10 },
});
