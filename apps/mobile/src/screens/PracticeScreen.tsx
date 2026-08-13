import { useCallback, useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";

import { Body, Button, Card, Chip, Muted, NavBar, Screen, Serif } from "../components/ui";
import { useNav, type ScreenProps } from "../navigation/Navigator";
import { listSelfPracticeSessions } from "../lib/self-practice/sessions";
import { colors, radius, spacing } from "../theme/tokens";

type PapersState =
  | { phase: "loading" }
  | { phase: "error"; message: string }
  | {
      phase: "ready";
      sessionCount: number;
      selfPracticeEnabled: boolean;
      trialAvailable: boolean;
      papersRemaining: number;
    };

export function PracticeScreen(_props: ScreenProps) {
  const nav = useNav();
  const [papersState, setPapersState] = useState<PapersState>({ phase: "loading" });
  const [refreshing, setRefreshing] = useState(false);

  // Practice is the launch surface. Library owns paper browsing and management.
  const reload = useCallback(async (refresh = false) => {
    if (refresh) {
      setRefreshing(true);
    } else {
      setPapersState({ phase: "loading" });
    }
    const result = await listSelfPracticeSessions();
    setPapersState(result.ok
      ? {
          phase: "ready",
          sessionCount: result.data.sessions.length,
          selfPracticeEnabled: result.data.self_practice_enabled,
          trialAvailable: result.data.trial_available,
          papersRemaining: result.data.papers_remaining,
        }
      : { phase: "error", message: result.message });
    setRefreshing(false);
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const selfPracticeEnabled = papersState.phase === "ready" && papersState.selfPracticeEnabled;
  const showComingSoon = papersState.phase === "ready" && !papersState.selfPracticeEnabled;

  return (
    <Screen refreshing={refreshing} onRefresh={() => void reload(true)}>
      <NavBar title="Practice papers" subtitle="Upload a paper. Get marked instantly." />
      <View style={styles.body}>
        <Card>
          <Chip tone="accent">{showComingSoon ? "Coming soon" : "Practice"}</Chip>
          <Serif style={styles.heroTitle}>{showComingSoon ? "Self-practice is nearly ready" : "Set up a new paper"}</Serif>
          <Body style={styles.heroBody}>
            {showComingSoon
              ? "We are finishing the paper setup and feedback experience before opening it to students."
              : "Upload a question paper and its mark scheme. Bujhchi splits it into questions and marks each one as you go."}
          </Body>
          {selfPracticeEnabled ? (
            <>
              <Button title="Set up a paper" full style={styles.gap} onPress={() => nav.navigate("PaperSetup")} />
              <Button title="See paper packs" kind="ghost" full onPress={() => nav.navigate("Paywall")} />
              <Button
                title={`Open library${papersState.sessionCount > 0 ? ` · ${papersState.sessionCount} paper${papersState.sessionCount === 1 ? "" : "s"}` : ""}`}
                kind="soft"
                full
                onPress={() => nav.switchTab("library")}
              />
            </>
          ) : null}
        </Card>

        {selfPracticeEnabled && papersState.trialAvailable ? <View style={styles.trial}>
          <View style={styles.dot} />
          <View style={styles.trialText}>
            <Body style={styles.trialTitle}>Try it free — first 2 questions</Body>
            <Muted>Upload any paper. One free trial per account.</Muted>
          </View>
        </View> : selfPracticeEnabled ? (
          <Muted style={styles.balance}>{papersState.papersRemaining} full paper unlock{papersState.papersRemaining === 1 ? "" : "s"} available.</Muted>
        ) : null}

        {papersState.phase === "loading" ? (
          <Muted style={styles.empty}>Checking practice access…</Muted>
        ) : papersState.phase === "error" ? (
          <Card>
            <Serif style={styles.heroTitle}>Couldn't load practice</Serif>
            <Body style={styles.heroBody}>{papersState.message}</Body>
            <Button title="Try again" kind="soft" full onPress={() => void reload()} />
          </Card>
        ) : null}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: spacing.lg, gap: spacing.xl },
  heroTitle: { fontSize: 18, fontWeight: "600", marginTop: spacing.xs },
  heroBody: { fontSize: 14, lineHeight: 21 },
  gap: { marginTop: spacing.sm },
  trial: {
    flexDirection: "row",
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderColor: colors.hairline,
    borderWidth: 1,
    borderRadius: radius.card,
    padding: spacing.lg,
  },
  dot: { width: 8, height: 8, borderRadius: radius.sm, backgroundColor: colors.accent, marginTop: 5 },
  trialText: { flex: 1, gap: spacing.xs },
  trialTitle: { color: colors.ink, fontWeight: "600", fontSize: 14 },
  balance: { textAlign: "center" },
  empty: { textAlign: "center", paddingVertical: spacing.md },
});
