import { useCallback, useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";

import {
  Banner,
  Body,
  Button,
  Chip,
  Divider,
  ErrorState,
  GroupHeader,
  ListGroup,
  ListRow,
  Loading,
  MarkBadge,
  Muted,
  NavBar,
  Ring,
  Screen,
  Serif,
} from "../components/ui";
import { QuestionContent } from "../components/QuestionContent";
import { useNav, type ScreenProps } from "../navigation/Navigator";
import { fetchStudentDelivery } from "../lib/student/deliveries";
import { PREVIEW_FEEDBACK } from "../lib/preview/fixtures";
import { colors, fonts, radius, spacing, toneFg, type Tone } from "../theme/tokens";

// Per-question view model shared by the real (released grade_results) and the
// sample paths. Real feedback never carries a subpart breakdown today, so that
// is optional and only the sample fills it.
interface FeedbackQ {
  question_number: string;
  label: string;
  awarded: number | null;
  max: number;
  tone: Tone;
  feedback: string;
  tags: string[];
  rubricItems: Array<{ label: string; points: number }>;
  subparts?: { label: string; mark: string; tone: Tone; note?: string }[];
}

interface FeedbackVM {
  title: string;
  batch_name: string;
  awarded: number;
  max: number;
  tone: Tone;
  headline: string;
  questions: FeedbackQ[];
  sample: boolean;
}

function toneForRatio(awarded: number, max: number): Tone {
  if (max <= 0) return "ink";
  const r = awarded / max;
  return r >= 0.7 ? "sage" : r >= 0.5 ? "straw" : "clay";
}

const PREVIEW_VM: FeedbackVM = {
  title: PREVIEW_FEEDBACK.title,
  batch_name: PREVIEW_FEEDBACK.batch_name,
  awarded: PREVIEW_FEEDBACK.awarded,
  max: PREVIEW_FEEDBACK.max,
  tone: PREVIEW_FEEDBACK.tone,
  headline: PREVIEW_FEEDBACK.headline,
  sample: true,
  questions: PREVIEW_FEEDBACK.questions.map((q) => ({
    question_number: q.question_number.replace(/^Q/, ""),
    label: `${q.question_number} · ${q.topic}`,
    awarded: q.awarded,
    max: q.max,
    tone: q.tone,
    feedback: q.improvement,
    tags: [],
    rubricItems: [],
    subparts: q.subparts,
  })),
};

type LoadState =
  | { phase: "loading" }
  | { phase: "error"; message: string }
  | { phase: "not_released"; title: string; batchName: string }
  | { phase: "ready"; vm: FeedbackVM };

// Module-scoped hand-off of the focused question to the detail screen, so the
// per-question view renders real released feedback (params stay JSON-ish).
let focusedQuestion: FeedbackQ | null = null;

export function FeedbackScreen({ params }: ScreenProps) {
  const nav = useNav();
  const deliveryId = typeof params.deliveryId === "string" ? params.deliveryId : undefined;
  const [state, setState] = useState<LoadState>(deliveryId ? { phase: "loading" } : { phase: "ready", vm: PREVIEW_VM });
  const [checking, setChecking] = useState(false);

  const load = useCallback(async () => {
    if (!deliveryId) {
      setState({ phase: "ready", vm: PREVIEW_VM });
      return;
    }
    const result = await fetchStudentDelivery(deliveryId);
    if (!result.ok) {
      setState({ phase: "error", message: result.message });
      return;
    }
    const d = result.data;
    // Answers are marked live as the student scans them, so a partial report
    // exists before release. Only show the waiting state when literally
    // nothing has been marked yet.
    const anyMarks = d.questions.some((q) => q.awarded_marks != null);
    if (!d.results_released && !anyMarks) {
      setState({ phase: "not_released", title: d.assignment_title, batchName: d.batch_name });
      return;
    }
    const awarded = d.awarded_total ?? 0;
    setState({
      phase: "ready",
      vm: {
        title: d.assignment_title,
        batch_name: d.batch_name,
        awarded,
        max: d.total_max_marks,
        tone: toneForRatio(awarded, d.total_max_marks),
        headline: d.results_released
          ? `You scored ${awarded} out of ${d.total_max_marks}. Tap a question to see what the examiner looked for.`
          : `${awarded} marks so far — answers are marked as you scan them. Tap a question for feedback.`,
        sample: false,
        questions: d.questions.map((q) => ({
          question_number: q.question_number,
          label: `Q${q.question_number}`,
          awarded: q.awarded_marks,
          max: q.max_marks,
          tone: toneForRatio(q.awarded_marks ?? 0, q.max_marks),
          feedback: q.student_feedback ?? "",
          tags: q.tags,
          rubricItems: q.applied_rubric_items,
        })),
      },
    });
  }, [deliveryId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (state.phase === "loading") {
    return (
      <Screen scroll={false}>
        <NavBar onBack={() => nav.goBack()} backLabel="My work" />
        <Loading />
      </Screen>
    );
  }
  if (state.phase === "error") {
    return (
      <Screen scroll={false}>
        <NavBar onBack={() => nav.goBack()} backLabel="My work" />
        <ErrorState message={state.message} onRetry={() => void load()} />
      </Screen>
    );
  }
  if (state.phase === "not_released") {
    return (
      <Screen scroll={false}>
        <NavBar onBack={() => nav.goBack()} backLabel="My work" />
        <View style={styles.body}>
          <View style={styles.chips}>
            <Chip ghost>{state.batchName}</Chip>
            <Chip tone="straw">Being marked</Chip>
          </View>
          <Serif style={styles.scoreTitle}>{state.title}</Serif>
          <Body style={styles.headline}>
            Your work is in. Marks show up here as soon as your teacher releases them — we&rsquo;ll
            send you a notification.
          </Body>
          <Button
            title="Check again"
            kind="soft"
            loading={checking}
            disabled={checking}
            onPress={async () => {
              setChecking(true);
              await load();
              setChecking(false);
            }}
          />
        </View>
      </Screen>
    );
  }

  const fb = state.vm;
  const pct = fb.max > 0 ? Math.round((fb.awarded / fb.max) * 100) : 0;

  return (
    <Screen>
      <NavBar onBack={() => nav.goBack()} backLabel="My work" />
      <View style={styles.body}>
        <View style={styles.chips}>
          <Chip ghost>{fb.batch_name}</Chip>
          {fb.sample ? <Chip tone="ink">Sample</Chip> : <Chip tone="sage">Released</Chip>}
        </View>

        <View style={styles.scoreRow}>
          <Ring value={fb.awarded} max={fb.max} tone={fb.tone} size={96} />
          <View style={styles.scoreText}>
            <Serif style={styles.scoreTitle}>{fb.title}</Serif>
            <Muted>{pct}%</Muted>
          </View>
        </View>

        <Body style={styles.headline}>{fb.headline}</Body>

        <View>
          <GroupHeader>By question · {fb.questions.length}</GroupHeader>
          <ListGroup>
            {fb.questions.map((q, i) => (
              <ListRow
                key={q.question_number}
                label={q.label}
                last={i === fb.questions.length - 1}
                trailing={
                  <Body style={[styles.qMark, { color: toneFg[q.tone] }]}>
                    {q.awarded != null ? `${q.awarded}/${q.max}` : `–/${q.max}`}
                  </Body>
                }
                onPress={() => {
                  focusedQuestion = q;
                  nav.navigate("FeedbackQuestion", { index: i, sample: fb.sample, question: q });
                }}
              />
            ))}
          </ListGroup>
        </View>

        {fb.sample ? (
          <Banner tone="accent" title="WHAT TO FIX NEXT" body={PREVIEW_FEEDBACK.whatToFix} />
        ) : null}
      </View>
    </Screen>
  );
}

export function FeedbackQuestionScreen({ params }: ScreenProps) {
  const nav = useNav();
  const sample = params.sample === true;
  const index = Number(params.index ?? 0);
  const paramQuestion = params.question as FeedbackQ | undefined;
  const q = paramQuestion ?? focusedQuestion ?? (sample ? PREVIEW_VM.questions[index] ?? PREVIEW_VM.questions[0]! : null);
  if (!q) {
    return (
      <Screen scroll={false}>
        <NavBar onBack={() => nav.goBack()} backLabel="Feedback" />
        <ErrorState message="This feedback question could not be restored. Go back and open it again." onRetry={() => nav.goBack()} />
      </Screen>
    );
  }
  const lost = q.awarded != null ? q.max - q.awarded : null;

  return (
    <Screen>
      <NavBar onBack={() => nav.goBack()} backLabel="Feedback" />
      <View style={styles.body}>
        <View style={styles.chips}>
          <Chip tone="ink">{q.label}</Chip>
          {lost != null && lost > 0 ? (
            <Chip tone="clay">{lost} marks lost</Chip>
          ) : q.awarded != null ? (
            <Chip tone="sage">Full marks</Chip>
          ) : null}
        </View>

        <View style={styles.scoreRow}>
          <MarkBadge value={q.awarded ?? "–"} max={q.max} tone={q.tone} size={56} />
          <View style={styles.scoreText}>
            <Serif style={styles.scoreTitle}>
              {q.awarded != null ? `${q.awarded} of ${q.max} marks` : `Out of ${q.max}`}
            </Serif>
            {q.tags.length > 0 ? <Muted>{q.tags.join(" · ")}</Muted> : null}
          </View>
        </View>

        {q.rubricItems.length > 0 ? (
          <View>
            <GroupHeader>How marks were awarded</GroupHeader>
            <View style={styles.subparts}>
              {q.rubricItems.map((item, index) => (
                <View key={`${item.label}-${index}`} style={styles.subpart}>
                  <View style={[styles.dot, { backgroundColor: colors.sage }]} />
                  <View style={styles.subpartText}><Body>{item.label}</Body></View>
                  <Body style={[styles.qMark, { color: colors.sage }]}>+{item.points}</Body>
                </View>
              ))}
            </View>
          </View>
        ) : q.subparts ? (
          <View>
            <GroupHeader>How marks were awarded</GroupHeader>
            <View style={styles.subparts}>
              {q.subparts.map((s, i) => (
                <View key={i} style={styles.subpart}>
                  <View style={[styles.dot, { backgroundColor: toneFg[s.tone] }]} />
                  <View style={styles.subpartText}>
                    <Body>{s.label}</Body>
                    {s.note ? <Muted style={{ color: colors.clay }}>{s.note}</Muted> : null}
                  </View>
                  <Body style={[styles.qMark, { color: toneFg[s.tone] }]}>{s.mark}</Body>
                </View>
              ))}
            </View>
          </View>
        ) : null}

        {q.feedback ? (
          <Banner tone="accent" title={sample ? "WHERE YOU CAN IMPROVE" : "EXAMINER FEEDBACK"}>
            <QuestionContent text={q.feedback} color={colors.ink2} />
          </Banner>
        ) : (
          <Muted>No written feedback for this question.</Muted>
        )}

        <Divider />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: spacing.lg, gap: spacing.xl, paddingTop: spacing.xs },
  chips: { flexDirection: "row", gap: spacing.sm },
  scoreRow: { flexDirection: "row", alignItems: "center", gap: spacing.lg },
  scoreText: { flex: 1, gap: spacing.xs },
  scoreTitle: { fontSize: 20, fontWeight: "600" },
  headline: { fontSize: 15, lineHeight: 23 },
  qMark: { fontFamily: fonts.serif, fontSize: 15, fontWeight: "600" },
  subparts: { gap: spacing.sm },
  subpart: {
    flexDirection: "row",
    gap: spacing.md,
    alignItems: "flex-start",
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.hairline,
    borderRadius: radius.row,
  },
  dot: { width: 8, height: 8, borderRadius: radius.sm, marginTop: 6 },
  subpartText: { flex: 1, gap: spacing.xs },
});
