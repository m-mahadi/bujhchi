import { useCallback, useEffect, useState } from "react";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";

import { Body, Button, Card, Chip, ErrorState, GroupHeader, Loading, Muted, NavBar, Screen, Serif, Sheet } from "../components/ui";
import { useNav, type ScreenProps } from "../navigation/Navigator";
import { deleteSelfPracticeSession, listSelfPracticeSessions } from "../lib/self-practice/sessions";
import type { SelfPracticeSessionListItem } from "@bujhchi/contracts";
import { colors, fonts, radius, spacing } from "../theme/tokens";

function whenLabel(iso: string): string {
  const days = Math.floor((Date.now() - Date.parse(iso)) / 86_400_000);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days} days ago`;
  return new Date(iso).toLocaleDateString();
}

function stateLabel(s: SelfPracticeSessionListItem): string {
  if (s.setup_status === "setup_complete") return `${s.question_count} questions`;
  if (s.setup_status === "setup_failed") return "Setup failed";
  return "Setting up…";
}

type LoadState =
  | { phase: "loading" }
  | { phase: "error"; message: string }
  | { phase: "ready"; sessions: SelfPracticeSessionListItem[]; selfPracticeEnabled: boolean };

export function LibraryScreen(_props: ScreenProps) {
  const nav = useNav();
  const [state, setState] = useState<LoadState>({ phase: "loading" });
  const [filter, setFilter] = useState("All");
  const [refreshing, setRefreshing] = useState(false);
  const [managing, setManaging] = useState<SelfPracticeSessionListItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async (refresh = false) => {
    if (refresh) {
      setRefreshing(true);
    } else {
      setState({ phase: "loading" });
    }
    const result = await listSelfPracticeSessions();
    setState(result.ok
      ? {
          phase: "ready",
          sessions: result.data.sessions,
          selfPracticeEnabled: result.data.self_practice_enabled,
        }
      : { phase: "error", message: result.message });
    setRefreshing(false);
  }, []);

  // Real papers, reloaded every time the tab mounts (tab switches remount).
  useEffect(() => {
    void load();
  }, [load]);

  const sessions = state.phase === "ready" ? state.sessions : [];
  const selfPracticeEnabled = state.phase === "ready" && state.selfPracticeEnabled;
  const uniqueSubjects = [...new Set(sessions.map((s) => s.subject).filter((s): s is string => !!s))];
  const subjects = ["All", ...uniqueSubjects.slice(0, 3)];
  const papers = sessions.filter((s) => filter === "All" || s.subject === filter);

  const paperLabel = (paper: SelfPracticeSessionListItem) =>
    `${paper.subject ?? "Paper"}${paper.paper_type ? ` · ${paper.paper_type}` : ""}`;

  const openPaper = (paper: SelfPracticeSessionListItem) =>
    nav.navigate("SelfPracticeSession", {
      sessionId: paper.session_id,
      preview: false,
      label: paperLabel(paper),
    });

  const deleteManaged = async () => {
    if (!managing) return;
    const target = managing;
    setDeleting(true);
    const result = await deleteSelfPracticeSession(target.session_id);
    setDeleting(false);
    setManaging(null);
    if (!result.ok) {
      Alert.alert("Couldn't delete", result.message);
      void load();
      return;
    }
    setState((previous) => previous.phase === "ready"
      ? { ...previous, sessions: previous.sessions.filter((paper) => paper.session_id !== target.session_id) }
      : previous);
  };

  if (state.phase === "loading") {
    return (
      <Screen scroll={false}>
        <NavBar title="Library" subtitle="Your unlocked papers" />
        <Loading />
      </Screen>
    );
  }

  if (state.phase === "error") {
    return (
      <Screen scroll={false}>
        <NavBar title="Library" subtitle="Your unlocked papers" />
        <ErrorState message={state.message} onRetry={() => void load()} />
      </Screen>
    );
  }

  return (
    <Screen refreshing={refreshing} onRefresh={() => void load(true)}>
      <NavBar title="Library" subtitle="Your unlocked papers" />
      <View style={styles.body}>
        {!selfPracticeEnabled ? (
          <Card>
            <Chip tone="accent">Coming soon</Chip>
            <Muted style={styles.emptyBody}>
              Your completed practice papers and feedback will live here when self-practice opens.
            </Muted>
          </Card>
        ) : subjects.length > 2 ? (
          <View style={styles.seg}>
            {subjects.map((f) => {
              const on = f === filter;
              return (
                <Pressable key={f} onPress={() => setFilter(f)} style={[styles.segItem, on && styles.segItemOn]}>
                  <Text style={[styles.segText, on && styles.segTextOn]} numberOfLines={1}>
                    {f}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}

        {selfPracticeEnabled && papers.length === 0 ? (
          <Card>
            <Chip tone="accent">Library</Chip>
            <Muted style={styles.emptyBody}>
              Papers you unlock show up here. Set one up from the Practice tab to get started.
            </Muted>
            <Button title="Set up a paper" full onPress={() => nav.navigate("PaperSetup")} />
          </Card>
        ) : selfPracticeEnabled ? (
          <>
            <GroupHeader>
              {papers.length} paper{papers.length === 1 ? "" : "s"}
            </GroupHeader>
            <View style={styles.list}>
              {papers.map((p) => {
                const label = paperLabel(p);
                const ready = p.setup_status === "setup_complete";
                return (
                  <Card
                    key={p.session_id}
                    onPress={() => openPaper(p)}
                    onLongPress={() => setManaging(p)}
                    accessibilityHint="Tap to open. Hold to manage or delete this paper."
                  >
                    <View style={styles.row}>
                      <View style={styles.qp}>
                        <Text style={styles.qpText}>QP</Text>
                      </View>
                      <View style={styles.rowText}>
                        <Text style={styles.ref} numberOfLines={1}>
                          {label}
                        </Text>
                        <Muted>
                          {stateLabel(p)} · {whenLabel(p.created_at)}
                        </Muted>
                      </View>
                      <Text style={styles.cta}>{ready ? "Open ›" : "Check ›"}</Text>
                    </View>
                    {p.session_type === "trial" ? <Chip tone="ink">Trial</Chip> : null}
                  </Card>
                );
              })}
            </View>
            <Muted style={styles.hint}>Hold a paper to manage or delete it.</Muted>
          </>
        ) : null}
      </View>

      <Sheet visible={managing != null} onClose={() => {
        if (!deleting) setManaging(null);
      }}>
        {managing ? (
          <>
            <Chip ghost>{paperLabel(managing)}</Chip>
            <Serif style={styles.sheetTitle}>Manage this paper</Serif>
            <Body style={styles.sheetBody}>
              {managing.setup_status === "setup_complete"
                ? "Deleting removes it and its marks from your library. This can't be undone."
                : "Deleting removes it from your library."}
            </Body>
            <Button title="Open paper" full disabled={deleting} onPress={() => {
              const paper = managing;
              setManaging(null);
              openPaper(paper);
            }} />
            <Button title="Delete paper" kind="danger" full loading={deleting} onPress={() => void deleteManaged()} />
            <Button title="Cancel" kind="ghost" full disabled={deleting} onPress={() => setManaging(null)} />
          </>
        ) : null}
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: spacing.lg, gap: spacing.md },
  seg: {
    flexDirection: "row",
    backgroundColor: colors.surface2,
    borderRadius: radius.row,
    borderWidth: 1,
    borderColor: colors.hairline,
    padding: 3,
  },
  segItem: { flex: 1, alignItems: "center", paddingVertical: spacing.sm, borderRadius: radius.sm, paddingHorizontal: 4 },
  segItemOn: { backgroundColor: colors.surface },
  segText: { color: colors.ink2, fontSize: 13 },
  segTextOn: { color: colors.ink, fontWeight: "600" },
  list: { gap: spacing.md },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  rowText: { flex: 1, gap: spacing.xs },
  ref: { color: colors.ink, fontFamily: fonts.mono, fontSize: 13 },
  cta: { color: colors.accent, fontSize: 13, fontWeight: "600" },
  emptyBody: { lineHeight: 21 },
  qp: {
    width: 48,
    height: 60,
    borderRadius: radius.sm,
    backgroundColor: colors.bg2,
    borderWidth: 1,
    borderColor: colors.hairline,
    alignItems: "center",
    justifyContent: "center",
  },
  qpText: { color: colors.ink3, fontFamily: fonts.mono, fontSize: 11 },
  hint: { textAlign: "center", paddingTop: spacing.xs, fontSize: 11 },
  sheetTitle: { fontSize: 20, fontWeight: "600" },
  sheetBody: { color: colors.ink2 },
});
