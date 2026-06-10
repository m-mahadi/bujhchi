import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { Body, Button, Card, Chip, Initials, Loading, Muted, NavBar, Ring, Screen, Serif, Sheet } from "../components/ui";
import { useNav, type ScreenProps } from "../navigation/Navigator";
import { fetchSelfPracticeResults, type SelfPracticeQuestionResult } from "../lib/self-practice/results";
import { shareSelfPracticeResult } from "../lib/self-practice/share";
import { PREVIEW_TEACHERS } from "../lib/preview/fixtures";
import { colors, fonts, radius, spacing, toneFg } from "../theme/tokens";

const SAMPLE_RESULTS: SelfPracticeQuestionResult[] = [
  {
    question_number: "1",
    status: "graded",
    awarded_marks: 4,
    max_marks: 5,
    student_feedback: "Strong method. You lost the final accuracy mark because the surd was not fully simplified.",
    subpart_breakdown: [
      { label: "M1", awarded_marks: 1, max_marks: 1, comment: "Correct method to expand the brackets." },
      { label: "A1", awarded_marks: 1, max_marks: 1, comment: "Correct value of a." },
      { label: "A1", awarded_marks: 0, max_marks: 1, comment: "b left unsimplified — needed b = 11/2." },
    ],
    tags: ["surds"],
    results_released_at: new Date().toISOString(),
  },
];

type LoadState =
  | { phase: "loading" }
  | { phase: "ready"; results: SelfPracticeQuestionResult[]; sample: boolean };

function tone(awarded: number | null, max: number): "sage" | "straw" | "clay" {
  if (awarded == null || max <= 0) return "clay";
  const r = awarded / max;
  return r >= 0.7 ? "sage" : r >= 0.5 ? "straw" : "clay";
}

export function SelfPracticeResultScreen({ params }: ScreenProps) {
  const nav = useNav();
  const sessionId = typeof params.sessionId === "string" ? params.sessionId : undefined;
  const preview = params.preview === true;
  const label = typeof params.label === "string" ? params.label : "Practice paper";
  const focusQuestion = typeof params.focusQuestion === "string" ? params.focusQuestion : undefined;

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

  // Show graded questions; put the one the student came from first.
  const ordered = useMemo(() => {
    if (state.phase !== "ready") return [];
    const graded = state.results.filter((r) => r.status === "graded");
    if (!focusQuestion) return graded;
    return [...graded].sort((a, b) =>
      a.question_number === focusQuestion ? -1 : b.question_number === focusQuestion ? 1 : 0,
    );
  }, [state, focusQuestion]);

  if (state.phase === "loading") {
    return (
      <Screen scroll={false}>
        <NavBar onBack={() => nav.goBack()} backLabel="Paper" />
        <View style={styles.center}>
          <Loading />
        </View>
      </Screen>
    );
  }

  const awarded = ordered.reduce((s, r) => s + (r.awarded_marks ?? 0), 0);
  const max = ordered.reduce((s, r) => s + r.max_marks, 0);
  const unmarked =
    state.phase === "ready"
      ? state.results.filter(
          (r) =>
            r.status === "blank" || r.status === "input_unreadable" || r.status === "system_failure",
        )
      : [];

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
  };

  return (
    <Screen>
      <NavBar
        onBack={() => nav.goBack()}
        backLabel="Paper"
        trailing={
          <Pressable hitSlop={8} onPress={() => setShareOpen(true)}>
            <Text style={styles.share}>Share</Text>
          </Pressable>
        }
      />
      <View style={styles.body}>
        <View style={styles.chips}>
          <Chip ghost>{label}</Chip>
          {state.sample ? <Chip tone="ink">Sample</Chip> : <Chip tone="sage">Your report</Chip>}
        </View>

        <View style={styles.scoreRow}>
          <Ring value={awarded} max={Math.max(1, max)} tone={tone(awarded, max)} size={88} />
          <View style={styles.scoreText}>
            <Serif style={styles.scoreTitle}>
              {awarded}/{max} marks
            </Serif>
            <Muted>{ordered.length} question{ordered.length === 1 ? "" : "s"} marked</Muted>
          </View>
        </View>

        {ordered.map((r) => {
          const t = tone(r.awarded_marks, r.max_marks);
          const focused = r.question_number === focusQuestion;
          return (
            <Card key={r.question_number} style={focused ? styles.focusCard : undefined}>
              <View style={styles.qTop}>
                <Chip tone="ink">Q{r.question_number}</Chip>
                <Text style={[styles.mark, { color: toneFg[t] }]}>
                  {r.awarded_marks}/{r.max_marks}
                </Text>
              </View>

              {r.student_feedback ? <Body style={styles.feedback}>{r.student_feedback}</Body> : null}

              {r.subpart_breakdown.length > 0 ? (
                <View style={styles.breakdown}>
                  {r.subpart_breakdown.map((sp, i) => {
                    const ok = sp.max_marks > 0 && sp.awarded_marks >= sp.max_marks;
                    return (
                      <View key={`${sp.label}-${i}`} style={styles.spRow}>
                        <View style={[styles.spBadge, { backgroundColor: ok ? colors.sageSoft : colors.claySoft }]}>
                          <Text style={[styles.spBadgeText, { color: ok ? toneFg.sage : toneFg.clay }]}>
                            {sp.label || `P${i + 1}`} {sp.awarded_marks}/{sp.max_marks}
                          </Text>
                        </View>
                        {sp.comment ? <Muted style={styles.spComment}>{sp.comment}</Muted> : null}
                      </View>
                    );
                  })}
                </View>
              ) : null}

              {r.tags.length > 0 ? (
                <View style={styles.tags}>
                  {r.tags.map((tag) => (
                    <Chip key={tag} ghost>
                      {tag}
                    </Chip>
                  ))}
                </View>
              ) : null}
            </Card>
          );
        })}

        {unmarked.length > 0 ? (
          <Card>
            <Body style={styles.feedback}>
              {unmarked.length} scan{unmarked.length === 1 ? "" : "s"} couldn&rsquo;t be marked (
              {unmarked.map((r) => `Q${r.question_number}`).join(", ")}). Go back to the paper and
              scan them again.
            </Body>
          </Card>
        ) : null}

        <Button title="Share with a teacher" kind="ghost" full onPress={() => setShareOpen(true)} />
      </View>

      <Sheet visible={shareOpen} onClose={() => setShareOpen(false)}>
        <Chip tone="ink">Private by default</Chip>
        <Serif style={styles.sheetTitle}>Share this result with a teacher?</Serif>
        <Body>You can share this one paper with one teacher, and revoke later.</Body>
        <ScrollView style={styles.teacherList}>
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
                <View style={[styles.checkbox, on && styles.checkboxOn]}>{on ? <Text style={styles.check}>✓</Text> : null}</View>
              </Pressable>
            );
          })}
        </ScrollView>
        <View style={styles.sheetActions}>
          <Button title="Keep private" kind="ghost" style={styles.flex1} onPress={() => setShareOpen(false)} />
          <Button title="Share" style={styles.flex2} loading={sharing} disabled={!picked} onPress={() => void doShare()} />
        </View>
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  body: { paddingHorizontal: spacing.lg, gap: spacing.lg, paddingTop: spacing.xs },
  chips: { flexDirection: "row", gap: spacing.sm },
  share: { color: colors.accent, fontSize: 15, fontWeight: "500" },
  scoreRow: { flexDirection: "row", alignItems: "center", gap: spacing.lg },
  scoreText: { flex: 1, gap: 2 },
  scoreTitle: { fontSize: 22, fontWeight: "600" },
  focusCard: { borderColor: colors.accent, borderWidth: 1.5 },
  qTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  mark: { fontFamily: fonts.serif, fontSize: 18, fontWeight: "700" },
  feedback: { color: colors.ink2, lineHeight: 21 },
  breakdown: { gap: spacing.sm, marginTop: spacing.xs },
  spRow: { gap: 4 },
  spBadge: { alignSelf: "flex-start", borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 3 },
  spBadgeText: { fontSize: 12, fontWeight: "700" },
  spComment: { lineHeight: 19 },
  tags: { flexDirection: "row", gap: spacing.sm, flexWrap: "wrap", marginTop: spacing.xs },
  sheetTitle: { fontSize: 22, fontWeight: "600" },
  teacherList: { maxHeight: 260 },
  teacher: { flexDirection: "row", alignItems: "center", gap: spacing.md, padding: spacing.md, borderRadius: 10, borderWidth: 1, marginBottom: spacing.sm },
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
