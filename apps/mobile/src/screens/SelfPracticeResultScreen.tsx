import { useCallback, useEffect, useState } from "react";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";

import { Banner, Body, Button, Card, Chip, Initials, Loading, Muted, NavBar, Ring, Screen, Serif, Sheet } from "../components/ui";
import { useNav, type ScreenProps } from "../navigation/Navigator";
import { fetchSelfPracticeResults, type SelfPracticeQuestionResult } from "../lib/self-practice/results";
import { shareSelfPracticeResult } from "../lib/self-practice/share";
import { selfPracticeStatus } from "../lib/student/status";
import { PREVIEW_TEACHERS } from "../lib/preview/fixtures";
import { colors, fonts, radius, spacing, toneFg } from "../theme/tokens";

const SAMPLE_RESULTS: SelfPracticeQuestionResult[] = [
  { question_number: "1", status: "graded", awarded_marks: 2, max_marks: 2, student_feedback: "Correct definition and unit.", tags: [], results_released_at: new Date().toISOString() },
  { question_number: "2", status: "graded", awarded_marks: 3, max_marks: 4, student_feedback: "Good shape, but mark the gradient region.", tags: ["graphs"], results_released_at: new Date().toISOString() },
  { question_number: "3", status: "graded", awarded_marks: 2, max_marks: 3, student_feedback: "Method right, but the final answer is missing its unit (N m).", tags: ["units"], results_released_at: new Date().toISOString() },
  { question_number: "4", status: "graded", awarded_marks: 3, max_marks: 3, student_feedback: "Clear, complete reasoning.", tags: [], results_released_at: new Date().toISOString() },
];

type LoadState =
  | { phase: "loading" }
  | { phase: "ready"; results: SelfPracticeQuestionResult[]; sample: boolean };

export function SelfPracticeResultScreen({ params }: ScreenProps) {
  const nav = useNav();
  const sessionId = typeof params.sessionId === "string" ? params.sessionId : undefined;
  const preview = params.preview === true;
  const label = typeof params.label === "string" ? params.label : "Practice paper";

  const [state, setState] = useState<LoadState>({ phase: "loading" });
  const [shareOpen, setShareOpen] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);

  const load = useCallback(async () => {
    if (sessionId && !preview) {
      const result = await fetchSelfPracticeResults(sessionId);
      if (result.ok && result.data.length > 0) {
        setState({ phase: "ready", results: result.data, sample: false });
        return;
      }
    }
    setState({ phase: "ready", results: SAMPLE_RESULTS, sample: true });
  }, [sessionId, preview]);

  useEffect(() => {
    void load();
  }, [load]);

  if (state.phase === "loading") {
    return (
      <Screen scroll={false}>
        <NavBar onBack={() => nav.goBack()} backLabel="Paper" />
        <Loading />
      </Screen>
    );
  }

  const graded = state.results.filter((r) => r.status === "graded");
  const awarded = graded.reduce((s, r) => s + (r.awarded_marks ?? 0), 0);
  const max = graded.reduce((s, r) => s + r.max_marks, 0);
  const tone = max > 0 && awarded / max >= 0.7 ? "sage" : awarded / max >= 0.5 ? "straw" : "clay";

  const doShare = async () => {
    if (!picked) return;
    setSharing(true);
    if (sessionId && !state.sample && picked.length === 36) {
      const result = await shareSelfPracticeResult(sessionId, { teacher_id: picked });
      setSharing(false);
      setShareOpen(false);
      Alert.alert(result.ok ? "Shared" : "Couldn't share", result.ok ? "Your teacher can now see this result." : result.message);
      return;
    }
    setSharing(false);
    setShareOpen(false);
    Alert.alert("Shared (preview)", "Sharing a real result calls the Block 44 share API; this confirms the flow.");
  };

  return (
    <Screen>
      <NavBar onBack={() => nav.goBack()} backLabel="Paper" trailing={<Pressable hitSlop={8} onPress={() => setShareOpen(true)}><Text style={styles.share}>Share</Text></Pressable>} />
      <View style={styles.body}>
        <View style={styles.chips}>
          <Chip ghost>{label}</Chip>
          {state.sample ? <Chip tone="ink">Sample</Chip> : <Chip tone="sage">Marked</Chip>}
        </View>

        <View style={styles.scoreRow}>
          <Ring value={awarded} max={Math.max(1, max)} tone={tone} size={96} />
          <View style={styles.scoreText}>
            <Serif style={styles.scoreTitle}>Instant marking</Serif>
            <Muted>{graded.length} of {state.results.length} questions marked</Muted>
          </View>
        </View>

        <View style={styles.list}>
          {state.results.map((r) => {
            const display = selfPracticeStatus(r.status);
            const t = r.awarded_marks != null && r.awarded_marks >= r.max_marks ? "sage" : r.awarded_marks != null && r.awarded_marks / r.max_marks >= 0.5 ? "straw" : "clay";
            return (
              <Card key={r.question_number}>
                <View style={styles.qTop}>
                  <Chip tone="ink">Q{r.question_number}</Chip>
                  {r.status === "graded" ? (
                    <Text style={[styles.mark, { color: toneFg[t] }]}>{r.awarded_marks}/{r.max_marks}</Text>
                  ) : (
                    <Chip tone={display.tone}>{display.label}</Chip>
                  )}
                </View>
                {r.student_feedback ? <Body>{r.student_feedback}</Body> : null}
                {r.tags.length > 0 ? (
                  <View style={styles.tags}>
                    {r.tags.map((tag) => (
                      <Chip key={tag} ghost>{tag}</Chip>
                    ))}
                  </View>
                ) : null}
              </Card>
            );
          })}
        </View>

        <Banner tone="accent" title="KEEP PRACTISING" body="Your self-practice is private until you choose to share it with a teacher." />
        <Button title="Share with a teacher" kind="ghost" full onPress={() => setShareOpen(true)} />
      </View>

      <Sheet visible={shareOpen} onClose={() => setShareOpen(false)}>
        <Chip tone="ink">Private by default</Chip>
        <Serif style={styles.sheetTitle}>Share this result with a teacher?</Serif>
        <Body>You can share this one paper with one teacher, and revoke later.</Body>
        <View style={styles.list}>
          {PREVIEW_TEACHERS.map((teacher) => {
            const on = picked === teacher.teacher_id;
            return (
              <Pressable
                key={teacher.teacher_id}
                onPress={() => setPicked(teacher.teacher_id)}
                style={[styles.teacher, on ? styles.teacherOn : styles.teacherOff]}
              >
                <Initials name={teacher.name} size={32} />
                <View style={styles.teacherText}>
                  <Body style={styles.teacherName}>{teacher.name}</Body>
                  <Muted>{teacher.batch}</Muted>
                </View>
                <View style={[styles.checkbox, on && styles.checkboxOn]}>
                  {on ? <Text style={styles.check}>✓</Text> : null}
                </View>
              </Pressable>
            );
          })}
        </View>
        <View style={styles.sheetActions}>
          <Button title="Keep private" kind="ghost" style={styles.flex1} onPress={() => setShareOpen(false)} />
          <Button title="Share" style={styles.flex2} loading={sharing} disabled={!picked} onPress={() => void doShare()} />
        </View>
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: spacing.lg, gap: spacing.lg, paddingTop: spacing.xs },
  chips: { flexDirection: "row", gap: spacing.sm },
  share: { color: colors.accent, fontSize: 15, fontWeight: "500" },
  scoreRow: { flexDirection: "row", alignItems: "center", gap: spacing.lg },
  scoreText: { flex: 1, gap: spacing.xs },
  scoreTitle: { fontSize: 20, fontWeight: "600" },
  list: { gap: spacing.md },
  qTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  mark: { fontFamily: fonts.serif, fontSize: 16, fontWeight: "600" },
  tags: { flexDirection: "row", gap: spacing.sm, flexWrap: "wrap" },
  sheetTitle: { fontSize: 22, fontWeight: "600" },
  teacher: { flexDirection: "row", alignItems: "center", gap: spacing.md, padding: spacing.md, borderRadius: 10, borderWidth: 1 },
  teacherOn: { backgroundColor: colors.surface2, borderColor: colors.accent, borderWidth: 1.5 },
  teacherOff: { backgroundColor: colors.bg2, borderColor: colors.hairline },
  teacherText: { flex: 1, gap: 2 },
  teacherName: { color: colors.ink, fontWeight: "600", fontSize: 13 },
  checkbox: { width: 18, height: 18, borderRadius: radius.pill, borderWidth: 1.5, borderColor: colors.hairlineStrong, alignItems: "center", justifyContent: "center" },
  checkboxOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  check: { color: colors.bg, fontSize: 10, fontWeight: "700" },
  sheetActions: { flexDirection: "row", gap: spacing.md },
  flex1: { flex: 1 },
  flex2: { flex: 2 },
});
