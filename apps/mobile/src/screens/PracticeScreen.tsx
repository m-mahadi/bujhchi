import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";

import { Body, Button, Card, Chip, GroupHeader, ListGroup, ListRow, Muted, NavBar, Screen, Serif } from "../components/ui";
import { useNav, type ScreenProps } from "../navigation/Navigator";
import { listSelfPracticeSessions } from "../lib/self-practice/sessions";
import type { SelfPracticeSessionListItem } from "@bujhchi/contracts";
import { colors, radius, spacing } from "../theme/tokens";

function statusLabel(s: SelfPracticeSessionListItem): string {
  if (s.setup_status === "setup_complete") return `${s.question_count} questions · tap to continue`;
  if (s.setup_status === "setup_failed") return "Setup failed";
  return "Setting up…";
}

export function PracticeScreen(_props: ScreenProps) {
  const nav = useNav();
  const [sessions, setSessions] = useState<SelfPracticeSessionListItem[]>([]);

  // Reload the student's own papers each time the tab mounts so a freshly set-up
  // paper can be resumed instead of re-created (which would burn another pack).
  useEffect(() => {
    let active = true;
    void listSelfPracticeSessions().then((result) => {
      if (active && result.ok) setSessions(result.data.sessions);
    });
    return () => {
      active = false;
    };
  }, []);

  const inProgress = sessions.filter((s) => s.setup_status !== "setup_failed").slice(0, 8);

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
            <GroupHeader>Your papers</GroupHeader>
            <ListGroup>
              {inProgress.map((s, i) => {
                const label = `${s.subject ?? "Paper"}${s.paper_type ? ` · ${s.paper_type}` : ""}`;
                return (
                  <ListRow
                    key={s.session_id}
                    label={label}
                    sub={statusLabel(s)}
                    last={i === inProgress.length - 1}
                    onPress={() =>
                      nav.navigate("SelfPracticeSession", {
                        sessionId: s.session_id,
                        preview: false,
                        label,
                      })
                    }
                  />
                );
              })}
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
