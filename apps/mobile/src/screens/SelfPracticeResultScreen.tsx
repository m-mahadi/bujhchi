// Self-practice mark reveal + paper summary.
//
// Refitted to the gallery direction in the Paper file "Bujhchi — UI", page
// "Self-practice — redesign": R09 "Mark reveal" is the single-question branch,
// R10 "Paper complete" is the whole-paper branch. Values (sizes, spacing,
// colours, radii) come from that file, not from the older dark mockups in `ui/`.
//
// Styling only — the loader, share flow and navigation are unchanged. This is
// the first screen on the gallery palette, so its light equivalents of
// Screen/Loading/ErrorState/NavBar live here until the shared primitives are
// refitted (Paper page "Components").

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { Initials, Sheet } from "../components/ui";
import { QuestionContent } from "../components/QuestionContent";
import { useNav, type ScreenProps } from "../navigation/Navigator";
import { fetchSelfPracticeResults, type SelfPracticeQuestionResult } from "../lib/self-practice/results";
import { shareSelfPracticeResult } from "../lib/self-practice/share";
import { fetchMyBatches } from "../lib/student/batches";
import { fonts, gallery, galleryRadius, spacing, touchTarget } from "../theme/tokens";

type LoadState =
  | { phase: "loading" }
  | { phase: "error"; message: string }
  | { phase: "ready"; results: SelfPracticeQuestionResult[] };

/** A teacher the student can share this paper with (from their real batches). */
interface ShareTarget {
  teacher_id: string;
  name: string;
  batch: string;
}

/**
 * The serif line above the feedback. Derived from the marks alone — the grading
 * contract has no headline field, so this is new display copy, not data.
 */
function headline(awarded: number, max: number): string {
  const lost = max - awarded;
  if (max <= 0) return "Marked.";
  if (lost === 0) return "Full marks.";
  if (awarded === 0) return "No marks this time.";
  if (lost === 1) return "One mark away.";
  return `${lost} marks away.`;
}

/**
 * Marks lost per tag, for R10's "Where your marks went".
 * A question's tags describe why it lost marks, so each of its tags carries that
 * question's shortfall; a question can therefore contribute to more than one row.
 */
function lossByTag(results: SelfPracticeQuestionResult[]): Array<{ tag: string; lost: number }> {
  const totals = new Map<string, number>();
  for (const r of results) {
    const lost = r.max_marks - (r.awarded_marks ?? 0);
    if (lost <= 0) continue;
    for (const tag of r.tags) totals.set(tag, (totals.get(tag) ?? 0) + lost);
  }
  return [...totals.entries()]
    .map(([tag, lost]) => ({ tag, lost }))
    .sort((a, b) => b.lost - a.lost)
    .slice(0, 4);
}

export function SelfPracticeResultScreen({ params }: ScreenProps) {
  const nav = useNav();
  const sessionId = typeof params.sessionId === "string" ? params.sessionId : undefined;
  const label = typeof params.label === "string" ? params.label : "Practice paper";
  const focusQuestion = typeof params.focusQuestion === "string" ? params.focusQuestion : undefined;

  const [state, setState] = useState<LoadState>({ phase: "loading" });
  const [shareOpen, setShareOpen] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const [teachers, setTeachers] = useState<ShareTarget[] | null>(null);
  const [teachersError, setTeachersError] = useState<string | null>(null);
  // Arriving from a question shows ONLY that question's report; the student can
  // switch to the whole-paper summary from there.
  const [focus, setFocus] = useState<string | undefined>(focusQuestion);

  const load = useCallback(async () => {
    if (!sessionId) {
      setState({ phase: "error", message: "This practice report is missing its paper. Open it again from Library." });
      return;
    }
    setState({ phase: "loading" });
    const result = await fetchSelfPracticeResults(sessionId);
    setState(result.ok
      ? { phase: "ready", results: result.data }
      : { phase: "error", message: result.message });
  }, [sessionId]);

  useEffect(() => {
    void load();
  }, [load]);

  // The share sheet offers the student's real teachers (one row per teacher,
  // newest batch wins).
  const loadTeachers = useCallback(async () => {
    setTeachers(null);
    setTeachersError(null);
    if (!sessionId) {
      setTeachers([]);
      return;
    }
    const result = await fetchMyBatches();
    if (!result.ok) {
      setTeachers([]);
      setTeachersError(result.message);
      return;
    }
    const seen = new Set<string>();
    const targets: ShareTarget[] = [];
    for (const b of result.data) {
      if (b.status !== "active" || !b.teacher_id || seen.has(b.teacher_id)) continue;
      seen.add(b.teacher_id);
      targets.push({ teacher_id: b.teacher_id, name: b.teacher_name || "Your teacher", batch: b.batch_name });
    }
    setTeachers(targets);
  }, [sessionId]);

  useEffect(() => {
    void loadTeachers();
  }, [loadTeachers]);

  // Graded questions in paper order (the API already sorts numerically).
  const ordered = useMemo(() => {
    if (state.phase !== "ready") return [];
    return state.results.filter((r) => r.status === "graded");
  }, [state]);
  const shown = focus ? ordered.filter((r) => r.question_number === focus) : ordered;

  if (state.phase === "loading") {
    return (
      <Wall>
        <TopBar onBack={() => nav.goBack()} />
        <View style={s.center}>
          <ActivityIndicator size="large" color={gallery.ink} />
        </View>
      </Wall>
    );
  }

  if (state.phase === "error") {
    return (
      <Wall>
        <TopBar onBack={() => nav.goBack()} />
        <View style={s.center}>
          <Text style={s.errorText}>{state.message}</Text>
          <PillButton title="Try again" onPress={() => void load()} />
        </View>
      </Wall>
    );
  }

  const awarded = shown.reduce((sum, r) => sum + (r.awarded_marks ?? 0), 0);
  const max = shown.reduce((sum, r) => sum + r.max_marks, 0);
  const unmarked = state.results.filter(
    (r) => r.status === "blank" || r.status === "input_unreadable" || r.status === "system_failure",
  );

  const doShare = async () => {
    if (!picked) return;
    setSharing(true);
    if (sessionId && picked.length === 36) {
      const result = await shareSelfPracticeResult(sessionId, { teacher_id: picked });
      setSharing(false);
      setShareOpen(false);
      Alert.alert(result.ok ? "Shared" : "Couldn't share", result.ok ? "Your teacher can now see this result." : result.message);
      return;
    }
    setSharing(false);
    setShareOpen(false);
  };

  const one = focus ? shown[0] : undefined;
  const eyebrow = one
    ? [`Q${one.question_number}`, ...one.tags].join(" · ")
    : label;

  const shareSheet = (
    <Sheet
      visible={shareOpen}
      onClose={() => setShareOpen(false)}
      style={s.sheet}
      handleStyle={s.sheetHandle}
    >
      <Text style={s.kicker}>PRIVATE BY DEFAULT</Text>
      <Text style={s.sheetTitle}>Share this result with a teacher?</Text>
      <Text style={s.sheetBody}>You can share this one paper with one teacher, and revoke later.</Text>
      {teachersError ? (
        <View style={s.sheetError}>
          <Text style={s.sheetBody}>{teachersError}</Text>
          <PillButton title="Try again" onPress={() => void loadTeachers()} />
        </View>
      ) : teachers == null ? (
        <ActivityIndicator color={gallery.ink} />
      ) : teachers.length === 0 ? (
        <Text style={s.sheetBody}>
          You haven&rsquo;t joined a teacher&rsquo;s batch yet. Join one with a class code and you can
          share results with that teacher.
        </Text>
      ) : (
        <ScrollView style={s.teacherList}>
          {teachers.map((teacher) => {
            const on = picked === teacher.teacher_id;
            return (
              <Pressable
                key={teacher.teacher_id}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
                onPress={() => setPicked(teacher.teacher_id)}
                style={({ pressed }) => [s.teacher, on ? s.teacherOn : s.teacherOff, pressed && s.pressed]}
              >
                <Initials
                  name={teacher.name}
                  size={32}
                  bg={on ? gallery.onInkTrack : gallery.plinth2}
                  fg={on ? gallery.onInk : gallery.ink2}
                />
                <View style={s.teacherText}>
                  <Text style={[s.rowLabel, on && s.onInkText]}>{teacher.name}</Text>
                  <Text style={[s.metaSmall, on && s.onInkMutedText]}>{teacher.batch}</Text>
                </View>
                <View style={[s.checkbox, on && s.checkboxOn]}>
                  {on ? <Text style={s.check}>✓</Text> : null}
                </View>
              </Pressable>
            );
          })}
        </ScrollView>
      )}
      <View style={s.sheetActions}>
        <PillButton title="Keep private" kind="outline" style={s.flex1} onPress={() => setShareOpen(false)} />
        <PillButton
          title="Share"
          style={s.flex2}
          loading={sharing}
          disabled={!picked || teachersError !== null || (teachers?.length ?? 0) === 0}
          onPress={() => void doShare()}
        />
      </View>
    </Sheet>
  );

  // ── R09 — Mark reveal (one question) ────────────────────────────
  if (one) {
    const lostRows = one.subpart_breakdown;
    return (
      <Wall>
        <TopBar onBack={() => nav.goBack()} caption={eyebrow} />
        <ScrollView contentContainerStyle={s.scroll} showsVerticalScrollIndicator={false}>
          <View style={s.revealHead}>
            <View style={s.markRow}>
              <Text style={s.markBig}>{one.awarded_marks ?? 0}</Text>
              <Text style={s.markOf}>/{one.max_marks}</Text>
            </View>
            <View style={s.revealText}>
              <Text style={s.headline}>{headline(one.awarded_marks ?? 0, one.max_marks)}</Text>
              {one.student_feedback ? (
                <View style={s.feedbackWrap}>
                  <QuestionContent text={one.student_feedback} color={gallery.ink2} align="center" />
                </View>
              ) : null}
            </View>
          </View>

          {lostRows.length > 0 ? (
            <View style={s.criteria}>
              {lostRows.map((sp, i) => {
                const ok = sp.max_marks > 0 && sp.awarded_marks >= sp.max_marks;
                return (
                  <View key={`${sp.label}-${i}`} style={[s.criterion, ok ? s.criterionOk : s.criterionLost]}>
                    <View style={[s.criterionMark, ok ? s.criterionMarkOk : s.criterionMarkLost]}>
                      <Text style={[s.criterionGlyph, ok ? s.criterionGlyphOk : s.criterionGlyphLost]}>
                        {ok ? "✓" : "✕"}
                      </Text>
                    </View>
                    <View style={s.criterionText}>
                      <Text style={s.rowLabel}>{sp.label || `Mark ${i + 1}`}</Text>
                      {!ok && sp.comment ? <Text style={s.criterionWhy}>{sp.comment}</Text> : null}
                    </View>
                    <Text style={[s.criterionScore, !ok && s.criterionScoreLost]}>
                      {sp.awarded_marks}/{sp.max_marks}
                    </Text>
                  </View>
                );
              })}
            </View>
          ) : null}
        </ScrollView>

        <View style={s.footer}>
          <PillButton title="Back to the paper" onPress={() => nav.goBack()} />
          <View style={s.footerLinks}>
            <TextLink label="See the whole paper" onPress={() => setFocus(undefined)} />
            <Text style={s.footerDot}>·</Text>
            <TextLink label="Share" onPress={() => setShareOpen(true)} />
          </View>
        </View>
        {shareSheet}
      </Wall>
    );
  }

  // ── R10 — Paper complete (whole paper) ──────────────────────────
  const percent = max > 0 ? Math.round((awarded / max) * 100) : 0;
  const losses = lossByTag(ordered);
  const worst = losses[0]?.lost ?? 0;

  return (
    <Wall>
      <TopBar onBack={() => nav.goBack()} />
      <ScrollView contentContainerStyle={s.scroll} showsVerticalScrollIndicator={false}>
        <View style={s.paperHead}>
          <Text style={s.kicker}>{ordered.length > 0 ? "PAPER MARKED" : "PRACTICE PAPER"}</Text>
          <Text style={s.paperTitle}>{label}</Text>
        </View>

        {ordered.length > 0 ? (
          <View style={s.totalCard}>
            <View style={s.totalTop}>
              <View style={s.markRow}>
                <Text style={s.totalBig}>{awarded}</Text>
                <Text style={s.totalOf}>/{max}</Text>
              </View>
              <Text style={s.totalPct}>{percent}%</Text>
            </View>
            <View style={s.segments}>
              {ordered.map((r) => (
                <View
                  key={r.question_number}
                  style={[
                    s.segment,
                    (r.awarded_marks ?? 0) >= r.max_marks && r.max_marks > 0
                      ? s.segmentFull
                      : s.segmentPartial,
                  ]}
                />
              ))}
            </View>
            <Text style={s.totalMeta}>
              {ordered.length} question{ordered.length === 1 ? "" : "s"} marked
              {unmarked.length > 0 ? ` · ${unmarked.length} couldn't be marked` : ""}
            </Text>
          </View>
        ) : (
          <View style={s.emptyCard}>
            <Text style={s.emptyTitle}>Nothing marked yet</Text>
            <Text style={s.sheetBody}>
              {unmarked.length > 0
                ? "Your scans couldn't be marked — go back to the paper and scan them again."
                : "Scan an answer from the paper and your marks will show up here."}
            </Text>
          </View>
        )}

        {losses.length > 0 ? (
          <View style={s.lossBlock}>
            <Text style={s.kickerTight}>WHERE YOUR MARKS WENT</Text>
            {losses.map((row, i) => (
              <View key={row.tag} style={[s.lossRow, i < losses.length - 1 && s.lossRowBorder]}>
                <Text style={s.lossLabel}>{row.tag}</Text>
                <View style={s.lossTrack}>
                  <View
                    style={[s.lossFill, { width: `${worst > 0 ? Math.round((row.lost / worst) * 100) : 0}%` }]}
                  />
                </View>
                <Text style={s.lossValue}>{row.lost}</Text>
              </View>
            ))}
          </View>
        ) : null}

        {ordered.length > 0 ? (
          <View style={s.questionList}>
            <Text style={s.kickerTight}>QUESTION BY QUESTION</Text>
            {ordered.map((r, i) => (
              <Pressable
                key={r.question_number}
                accessibilityRole="button"
                accessibilityLabel={`Question ${r.question_number}, ${r.awarded_marks ?? 0} of ${r.max_marks} marks`}
                onPress={() => setFocus(r.question_number)}
                style={({ pressed }) => [s.qRow, i < ordered.length - 1 && s.qRowBorder, pressed && s.pressed]}
              >
                <Text style={s.qNumber}>Q{r.question_number}</Text>
                <Text style={s.qTags} numberOfLines={1}>
                  {r.tags.join(" · ")}
                </Text>
                <Text style={s.qMark}>
                  {r.awarded_marks ?? 0}/{r.max_marks}
                </Text>
                <Text style={s.qChevron}>›</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
      </ScrollView>

      <View style={s.footer}>
        {ordered.length > 0 ? (
          <PillButton title="Show a teacher" onPress={() => setShareOpen(true)} />
        ) : null}
        <PillButton
          title="Back to the paper"
          kind={ordered.length > 0 ? "outline" : "ink"}
          onPress={() => nav.goBack()}
        />
      </View>
      {shareSheet}
    </Wall>
  );
}

// ── Local gallery primitives ───────────────────────────────────────
// ponytail: these live here, not in components/ui.tsx, because the shared
// primitives are still on the dark palette. Fold them into ui.tsx when the
// Components page lands — do not grow a second design system here.

function Wall({ children }: { children: ReactNode }) {
  return (
    <View style={s.wall}>
      <StatusBar barStyle="dark-content" backgroundColor={gallery.wall} />
      {children}
    </View>
  );
}

function TopBar({ onBack, caption }: { onBack: () => void; caption?: string }) {
  return (
    <View style={s.topBar}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Back"
        hitSlop={8}
        onPress={onBack}
        style={({ pressed }) => [s.backTarget, pressed && s.pressed]}
      >
        <View style={s.backCircle}>
          <Text style={s.backGlyph}>‹</Text>
        </View>
      </Pressable>
      {caption ? (
        <Text style={s.topCaption} numberOfLines={1}>
          {caption}
        </Text>
      ) : null}
      <View style={s.backTarget} />
    </View>
  );
}

function PillButton({
  title,
  onPress,
  kind = "ink",
  disabled = false,
  loading = false,
  style,
}: {
  title: string;
  onPress?: () => void;
  kind?: "ink" | "outline";
  disabled?: boolean;
  loading?: boolean;
  style?: object;
}) {
  const isDisabled = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: isDisabled }}
      disabled={isDisabled}
      onPress={onPress}
      style={({ pressed }) => [
        s.pill,
        kind === "ink" ? s.pillInk : s.pillOutline,
        isDisabled && s.pillDisabled,
        pressed && !isDisabled && s.pressed,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={kind === "ink" ? gallery.onInk : gallery.ink} />
      ) : (
        <Text style={[s.pillText, kind === "ink" && s.pillTextInk]}>{title}</Text>
      )}
    </Pressable>
  );
}

function TextLink({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      hitSlop={14}
      onPress={onPress}
      style={({ pressed }) => [s.linkTarget, pressed && s.pressed]}
    >
      <Text style={s.link}>{label}</Text>
    </Pressable>
  );
}

const TOP_INSET = Platform.OS === "android" ? StatusBar.currentHeight ?? 48 : 48;

const s = StyleSheet.create({
  wall: { flex: 1, backgroundColor: gallery.wall },
  scroll: { paddingBottom: spacing.xxxl },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: spacing.xl, paddingHorizontal: 32 },
  errorText: { color: gallery.ink2, fontSize: 15, lineHeight: 22, textAlign: "center" },
  pressed: { opacity: 0.7 },

  // Top bar — R09 header. Core RN has no Android status-bar inset, so add it.
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.xl,
    paddingTop: TOP_INSET + spacing.sm,
    paddingBottom: spacing.xxl,
  },
  backTarget: { width: touchTarget, height: touchTarget, alignItems: "flex-start", justifyContent: "center" },
  backCircle: {
    width: 36,
    height: 36,
    borderRadius: galleryRadius.pill,
    backgroundColor: gallery.plinth,
    alignItems: "center",
    justifyContent: "center",
  },
  backGlyph: { color: gallery.ink, fontSize: 22, lineHeight: 24, marginTop: -2 },
  topCaption: {
    flex: 1,
    textAlign: "center",
    color: gallery.ink2,
    fontFamily: fonts.mono,
    fontSize: 11,
    lineHeight: 14,
  },

  // R09 — the reveal.
  revealHead: { alignItems: "center", gap: spacing.lg, paddingHorizontal: 32, paddingBottom: spacing.xxxl },
  markRow: { flexDirection: "row", alignItems: "baseline", gap: 6 },
  markBig: {
    color: gallery.ink,
    fontFamily: fonts.serif,
    fontSize: 112,
    lineHeight: 116,
    letterSpacing: -4,
  },
  markOf: { color: gallery.ink2, fontFamily: fonts.serif, fontSize: 40, lineHeight: 48 },
  revealText: { alignItems: "center", gap: spacing.sm },
  headline: {
    color: gallery.ink,
    fontFamily: fonts.serif,
    fontSize: 24,
    lineHeight: 30,
    textAlign: "center",
  },
  feedbackWrap: { alignSelf: "stretch" },

  // R09 — mark-point criteria.
  criteria: { paddingHorizontal: spacing.xl, gap: spacing.sm },
  criterion: { flexDirection: "row", gap: spacing.md, padding: spacing.lg, borderRadius: galleryRadius.row },
  criterionOk: { backgroundColor: gallery.plinth, alignItems: "center" },
  criterionLost: { backgroundColor: gallery.claySoft, alignItems: "flex-start" },
  criterionMark: {
    width: 22,
    height: 22,
    borderRadius: galleryRadius.pill,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  criterionMarkOk: { backgroundColor: gallery.cobalt },
  criterionMarkLost: { borderWidth: 2, borderColor: gallery.clay, marginTop: 1 },
  criterionGlyph: { fontSize: 12, fontWeight: "700" },
  criterionGlyphOk: { color: gallery.onInk },
  criterionGlyphLost: { color: gallery.clay, fontSize: 11 },
  criterionText: { flex: 1, gap: 3, minWidth: 0 },
  criterionWhy: { color: gallery.clay, fontSize: 12, lineHeight: 18 },
  criterionScore: {
    color: gallery.ink2,
    fontFamily: fonts.mono,
    fontSize: 12,
    lineHeight: 16,
    flexShrink: 0,
  },
  criterionScoreLost: { color: gallery.clay },

  // R10 — paper header + total card.
  paperHead: { paddingHorizontal: spacing.xl, paddingBottom: spacing.xxl, gap: 6 },
  kicker: {
    color: gallery.ink2,
    fontFamily: fonts.mono,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 1.3,
  },
  kickerTight: {
    color: gallery.ink2,
    fontFamily: fonts.mono,
    fontSize: 10,
    lineHeight: 12,
    letterSpacing: 1.4,
    marginBottom: spacing.md,
  },
  paperTitle: { color: gallery.ink, fontFamily: fonts.serif, fontSize: 32, lineHeight: 38, letterSpacing: -0.6 },
  totalCard: {
    backgroundColor: gallery.ink,
    borderRadius: galleryRadius.card,
    marginHorizontal: spacing.xl,
    marginBottom: spacing.xl,
    paddingVertical: 28,
    paddingHorizontal: spacing.xxl,
    gap: 18,
  },
  totalTop: { flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between" },
  totalBig: { color: gallery.onInk, fontFamily: fonts.serif, fontSize: 72, lineHeight: 76, letterSpacing: -2 },
  totalOf: { color: gallery.onInkMuted, fontFamily: fonts.serif, fontSize: 28, lineHeight: 34 },
  totalPct: { color: gallery.onInk, fontFamily: fonts.serif, fontSize: 24, lineHeight: 30 },
  segments: { flexDirection: "row", gap: 3 },
  segment: { flex: 1, height: 5, borderRadius: galleryRadius.pill },
  segmentFull: { backgroundColor: gallery.cobalt },
  segmentPartial: { backgroundColor: gallery.onInkTrack },
  totalMeta: { color: gallery.onInkMuted, fontSize: 12, lineHeight: 18 },

  emptyCard: {
    marginHorizontal: spacing.xl,
    marginBottom: spacing.xl,
    padding: spacing.xl,
    borderRadius: galleryRadius.card,
    borderWidth: 1,
    borderColor: gallery.hair,
    gap: spacing.sm,
  },
  emptyTitle: { color: gallery.ink, fontFamily: fonts.serif, fontSize: 20, lineHeight: 26 },

  // R10 — where marks went.
  lossBlock: { paddingHorizontal: spacing.xl, paddingTop: spacing.sm },
  lossRow: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingVertical: 14 },
  lossRowBorder: { borderBottomWidth: 1, borderBottomColor: gallery.hair },
  lossLabel: { flex: 1, color: gallery.ink, fontSize: 14, lineHeight: 18 },
  lossTrack: {
    width: 70,
    height: 5,
    borderRadius: galleryRadius.pill,
    backgroundColor: gallery.plinth2,
    overflow: "hidden",
    flexShrink: 0,
  },
  lossFill: { height: 5, backgroundColor: gallery.clay },
  lossValue: {
    width: 24,
    textAlign: "right",
    color: gallery.ink,
    fontFamily: fonts.serif,
    fontSize: 16,
    lineHeight: 20,
    flexShrink: 0,
  },

  // R10 — per-question rows into R09.
  questionList: { paddingHorizontal: spacing.xl, paddingTop: spacing.xxl },
  qRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    minHeight: touchTarget,
    paddingVertical: spacing.md,
  },
  qRowBorder: { borderBottomWidth: 1, borderBottomColor: gallery.hair },
  qNumber: { width: 34, color: gallery.ink, fontFamily: fonts.mono, fontSize: 12, flexShrink: 0 },
  qTags: { flex: 1, color: gallery.ink2, fontSize: 13, lineHeight: 18 },
  qMark: { color: gallery.ink, fontFamily: fonts.serif, fontSize: 17, lineHeight: 22, flexShrink: 0 },
  qChevron: { width: 10, color: gallery.ink2, fontSize: 17, flexShrink: 0 },

  // Footer.
  footer: { paddingHorizontal: spacing.xl, paddingTop: spacing.xl, paddingBottom: 28, gap: spacing.md },
  pill: {
    minHeight: 52,
    borderRadius: galleryRadius.pill,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.xxl,
    borderWidth: 1,
  },
  pillInk: { backgroundColor: gallery.ink, borderColor: gallery.ink },
  pillOutline: { backgroundColor: gallery.wall, borderColor: gallery.hair },
  pillDisabled: { opacity: 0.4 },
  pillText: { color: gallery.ink, fontSize: 15, fontWeight: "500" },
  pillTextInk: { color: gallery.onInk },
  footerLinks: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.lg },
  footerDot: { color: gallery.ink2 },
  linkTarget: { minHeight: touchTarget, justifyContent: "center" },
  link: { color: gallery.ink2, fontSize: 13, lineHeight: 16 },

  // Share sheet (gallery surface via Sheet's style override).
  sheet: { backgroundColor: gallery.wall, gap: spacing.lg },
  sheetHandle: { backgroundColor: gallery.plinth2 },
  sheetTitle: { color: gallery.ink, fontFamily: fonts.serif, fontSize: 22, lineHeight: 28 },
  sheetBody: { color: gallery.ink2, fontSize: 14, lineHeight: 21 },
  sheetError: { gap: spacing.md },
  sheetActions: { flexDirection: "row", gap: spacing.md },
  flex1: { flex: 1 },
  flex2: { flex: 2 },
  teacherList: { maxHeight: 260 },
  teacher: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.md,
    minHeight: touchTarget,
    borderRadius: galleryRadius.row,
    borderWidth: 1,
    marginBottom: spacing.sm,
  },
  // Selected inverts to a black card (gallery rule).
  teacherOn: { backgroundColor: gallery.ink, borderColor: gallery.ink },
  teacherOff: { backgroundColor: gallery.plinth, borderColor: gallery.plinth },
  teacherText: { flex: 1, gap: 2 },
  rowLabel: { color: gallery.ink, fontSize: 14, lineHeight: 18 },
  metaSmall: { color: gallery.ink2, fontSize: 12, lineHeight: 16 },
  onInkText: { color: gallery.onInk },
  onInkMutedText: { color: gallery.onInkMuted },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: galleryRadius.pill,
    borderWidth: 1.5,
    borderColor: gallery.ink3,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  checkboxOn: { backgroundColor: gallery.cobalt, borderColor: gallery.cobalt },
  check: { color: gallery.onInk, fontSize: 12, fontWeight: "700" },
});
