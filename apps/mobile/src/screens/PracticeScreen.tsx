import { StyleSheet, View } from "react-native";

import { Body, Button, Card, Chip, GroupHeader, ListGroup, ListRow, Muted, NavBar, Screen, Serif } from "../components/ui";
import { useNav, type ScreenProps } from "../navigation/Navigator";
import { PREVIEW_LIBRARY } from "../lib/preview/fixtures";
import { colors, radius, spacing } from "../theme/tokens";

export function PracticeScreen(_props: ScreenProps) {
  const nav = useNav();
  const inProgress = PREVIEW_LIBRARY.filter((p) => p.state.includes("in progress")).slice(0, 2);

  return (
    <Screen>
      <NavBar title="Practice papers" subtitle="Upload a paper. Get marked instantly." />
      <View style={styles.body}>
        <Card>
          <Chip tone="accent">Practice</Chip>
          <Serif style={styles.heroTitle}>Set up a new paper</Serif>
          <Body style={styles.heroBody}>
            Upload a question paper and its mark scheme. Bujhchi splits it into questions and marks each one as you go.
          </Body>
          <Button title="Set up a paper" full style={styles.gap} onPress={() => nav.navigate("PaperSetup")} />
          <Button title="See paper packs" kind="ghost" full onPress={() => nav.navigate("Paywall")} />
        </Card>

        {/* Free trial nudge */}
        <View style={styles.trial}>
          <View style={styles.dot} />
          <View style={styles.trialText}>
            <Body style={styles.trialTitle}>Try it free — first 2 questions</Body>
            <Muted>Upload any paper. One free trial per account.</Muted>
          </View>
        </View>

        {inProgress.length > 0 ? (
          <View>
            <GroupHeader action="Sample">Continue practising</GroupHeader>
            <ListGroup>
              {inProgress.map((p, i) => (
                <ListRow
                  key={p.ref}
                  label={p.ref}
                  sub={p.state}
                  last={i === inProgress.length - 1}
                  onPress={() => nav.navigate("SelfPracticeSession", { preview: true, label: p.ref })}
                />
              ))}
            </ListGroup>
          </View>
        ) : null}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: spacing.lg, gap: spacing.xl },
  heroTitle: { fontSize: 20, fontWeight: "600", marginTop: spacing.xs },
  heroBody: { fontSize: 13, lineHeight: 20 },
  gap: { marginTop: spacing.sm },
  trial: {
    flexDirection: "row",
    gap: spacing.md,
    backgroundColor: colors.surface2,
    borderRadius: radius.card,
    padding: spacing.lg,
  },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.accent, marginTop: 5 },
  trialText: { flex: 1, gap: 2 },
  trialTitle: { color: colors.ink, fontWeight: "600", fontSize: 13 },
});
