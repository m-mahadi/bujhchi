import { useCallback, useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import Pdf from "react-native-pdf";

import { Body, Button, Chip, Loading, Muted, NavBar, Screen, Serif } from "../components/ui";
import { useNav, type ScreenProps } from "../navigation/Navigator";
import { fetchSelfPracticeSession } from "../lib/self-practice/sessions";
import { fetchSelfPracticeResults, type SelfPracticeQuestionResult } from "../lib/self-practice/results";
import { uploadSelfPracticeAnswer } from "../lib/self-practice/upload";
import type { CapturedAnswer } from "../lib/capture/types";
import { colors, fonts, spacing, toneFg } from "../theme/tokens";

interface SessionQuestion {
  question_number: string;
  question_text: string;
  max_marks: number;
  page_numbers: number[];
}

type LocalStatus = "not_started" | "uploaded";

/**
 * The JS navigator only mounts the top screen, so opening the scan screen
 * UNMOUNTS this one. We keep per-session UI state (current question, answered,
 * loaded paper, per-question results) in a module store keyed by session id so it
 * survives the scan round-trip; the capture callback (which fires while this
 * screen is unmounted) writes straight to it.
 */
interface SpUiState {
  index: number;
  answered: Record<string, LocalStatus>;
  results: Record<string, SelfPracticeQuestionResult>;
  questions: SessionQuestion[];
  qpUrl: string | null;
  ready: boolean;
}
const SP_UI: Record<string, SpUiState> = {};
function spUi(sessionId: string | undefined): SpUiState {
  const key = sessionId ?? "preview";
  return (SP_UI[key] ??= { index: 0, answered: {}, results: {}, questions: [], qpUrl: null, ready: false });
}

const POLL_INTERVAL_MS = 3000;
const MAX_POLLS = 40;
const GRADE_POLL_MS = 4000;
const MAX_GRADE_POLLS = 30; // ~2 min for a grade to land

type Phase = "processing" | "ready" | "failed";

export function SelfPracticeSessionScreen({ params }: ScreenProps) {
  const nav = useNav();
  const sessionId = typeof params.sessionId === "string" ? params.sessionId : undefined;
  const label = typeof params.label === "string" ? params.label : "Practice paper";
  const ui = spUi(sessionId);

  const [phase, setPhase] = useState<Phase>(ui.ready ? "ready" : "processing");
  const [questions, setQuestions] = useState<SessionQuestion[]>(ui.questions);
  const [qpUrl, setQpUrl] = useState<string | null>(ui.qpUrl);
  const [index, setIndexState] = useState(ui.index);
  const [statuses, setStatuses] = useState<Record<string, LocalStatus>>(() => ({ ...ui.answered }));
  const [results, setResults] = useState<Record<string, SelfPracticeQuestionResult>>(() => ({ ...ui.results }));
  const [numPages, setNumPages] = useState(0);
  const pollsRef = useRef(0);
  const phaseRef = useRef(phase);
  phaseRef.current = phase;

  const setIndex = useCallback(
    (next: number) => {
      const clamped = Math.max(0, next);
      ui.index = clamped;
      setIndexState(clamped);
    },
    [ui],
  );

  // Initial setup poll (skipped if the store already loaded this paper).
  useEffect(() => {
    if (!sessionId) {
      setPhase("failed");
      return;
    }
    if (ui.ready) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const poll = async () => {
      const result = await fetchSelfPracticeSession(sessionId);
      if (!active || phaseRef.current !== "processing") return;
      if (result.ok) {
        if (result.data.setup_status === "setup_complete" && result.data.extracted_questions?.length) {
          const qs = result.data.extracted_questions.map((q) => ({
            question_number: q.question_number,
            question_text: q.question_text,
            max_marks: q.max_marks,
            page_numbers: q.context_page_numbers ?? [],
          }));
          ui.questions = qs;
          ui.qpUrl = result.data.question_paper_url?.signed_url ?? null;
          ui.ready = true;
          setQuestions(qs);
          setQpUrl(ui.qpUrl);
          setPhase("ready");
          return;
        }
        if (result.data.setup_status === "setup_failed") {
          setPhase("failed");
          return;
        }
      }
      pollsRef.current += 1;
      if (pollsRef.current >= MAX_POLLS) {
        setPhase("failed");
        return;
      }
      timer = setTimeout(() => void poll(), POLL_INTERVAL_MS);
    };
    void poll();
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
    };
  }, [sessionId, ui]);

  // Load grades: fetch the FULL result set immediately on mount (so results never
  // disappear on return), then keep polling while any answer is still awaiting a
  // grade. Always replaces the map with the server truth.
  useEffect(() => {
    if (!sessionId) return;
    let active = true;
    let attempts = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const tick = async () => {
      const res = await fetchSelfPracticeResults(sessionId);
      if (!active) return;
      if (res.ok) {
        const map: Record<string, SelfPracticeQuestionResult> = {};
        for (const r of res.data) {
          if (r.status === "graded") map[r.question_number] = r;
        }
        ui.results = map;
        setResults(map);
      }
      attempts += 1;
      const stillPending = Object.keys(ui.answered).some(
        (qn) => ui.answered[qn] === "uploaded" && !ui.results[qn],
      );
      if (active && stillPending && attempts < MAX_GRADE_POLLS) {
        timer = setTimeout(() => void tick(), GRADE_POLL_MS);
      }
    };
    void tick();
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
    };
  }, [sessionId, statuses, ui]);

  const onCaptured = useCallback(
    (questionNumber: string, answer: CapturedAnswer) => {
      ui.answered[questionNumber] = "uploaded";
      setStatuses({ ...ui.answered });
      if (sessionId) {
        void uploadSelfPracticeAnswer(sessionId, answer).then((result) => {
          ui.answered[questionNumber] = result.ok ? "uploaded" : "not_started";
          setStatuses({ ...ui.answered });
        });
      }
    },
    [sessionId, ui],
  );

  const scanCurrent = (q: SessionQuestion) => {
    nav.navigate("PracticeTake", {
      questionNumber: q.question_number,
      assignmentTitle: label,
      onConfirm: (answer: CapturedAnswer) => onCaptured(q.question_number, answer),
    });
  };

  const openReport = () =>
    nav.navigate("SelfPracticeResult", {
      sessionId,
      preview: false,
      label,
      focusQuestion: questions[index]?.question_number,
    });

  if (phase === "processing") {
    return (
      <Screen scroll={false}>
        <NavBar onBack={() => nav.goBack()} backLabel="Practice" />
        <View style={styles.center}>
          <Loading />
          <Serif style={styles.centerTitle}>Setting up your paper…</Serif>
          <Muted style={styles.centerBody}>Reading the PDF and pulling out the questions.</Muted>
        </View>
      </Screen>
    );
  }

  if (phase === "failed") {
    return (
      <Screen scroll={false}>
        <NavBar onBack={() => nav.goBack()} backLabel="Practice" />
        <View style={styles.center}>
          <Serif style={styles.centerTitle}>Setup didn&rsquo;t finish</Serif>
          <Muted style={styles.centerBody}>We couldn&rsquo;t read this paper. Go back and set it up again.</Muted>
          <Button title="Back to practice" onPress={() => nav.goBack()} />
        </View>
      </Screen>
    );
  }

  const q = questions[index];
  if (!q) {
    return (
      <Screen scroll={false}>
        <NavBar onBack={() => nav.goBack()} backLabel="Practice" />
        <View style={styles.center}>
          <Muted>No questions found in this paper.</Muted>
        </View>
      </Screen>
    );
  }

  const result = results[q.question_number];
  const status = statuses[q.question_number] ?? "not_started";
  const rawPage = q.page_numbers[0] ?? 1;
  // Clamp to the PDF's real page count — requesting a page beyond the document
  // can hard-crash react-native-pdf on Android (the "app shuts down on Next" bug).
  const page = numPages > 0 ? Math.min(Math.max(1, rawPage), numPages) : Math.max(1, rawPage);
  const isFirst = index === 0;
  const isLast = index === questions.length - 1;
  const scoreTone =
    result == null
      ? "ink"
      : result.awarded_marks != null && result.awarded_marks >= result.max_marks
        ? "sage"
        : result.awarded_marks != null && result.max_marks > 0 && result.awarded_marks / result.max_marks >= 0.5
          ? "straw"
          : "clay";

  return (
    <Screen scroll={false}>
      <NavBar onBack={() => nav.goBack()} backLabel="Practice" />
      <View style={styles.header}>
        <View style={styles.headerRow}>
          <Serif style={styles.qTitle}>
            Question {q.question_number} · {q.max_marks} marks
          </Serif>
          <Muted>
            {index + 1} / {questions.length}
          </Muted>
        </View>
      </View>

      <View style={styles.viewer}>
        {qpUrl ? (
          <Pdf
            key={qpUrl}
            source={{ uri: qpUrl, cache: true }}
            page={page}
            trustAllCerts={false}
            style={styles.pdf}
            renderActivityIndicator={() => <Loading />}
            onLoadComplete={(n) => setNumPages(n)}
            onError={() => {}}
          />
        ) : (
          <View style={styles.fallback}>
            <Body>{q.question_text}</Body>
          </View>
        )}
      </View>

      <View style={styles.footer}>
        {result ? (
          <View style={styles.resultCard}>
            <View style={styles.resultTop}>
              <Text style={styles.resultLabel}>Marked</Text>
              <Text style={[styles.resultMark, { color: toneFg[scoreTone] }]}>
                {result.awarded_marks}/{result.max_marks}
              </Text>
            </View>
            <Body numberOfLines={2} style={styles.resultPreview}>
              {result.student_feedback || "Tap to see your full report."}
            </Body>
            <View style={styles.resultActions}>
              <Button title="See full report" size="sm" style={styles.flex1} onPress={openReport} />
              <Button title="Scan again" kind="soft" size="sm" style={styles.flex1} onPress={() => scanCurrent(q)} />
            </View>
          </View>
        ) : status === "uploaded" ? (
          <View style={styles.marking}>
            <Loading />
            <Muted>Marking your answer… this takes a few seconds.</Muted>
          </View>
        ) : (
          <Button title="Scan answer" full onPress={() => scanCurrent(q)} />
        )}

        <View style={styles.nav}>
          <Button title="Previous" kind="soft" size="sm" disabled={isFirst} onPress={() => setIndex(index - 1)} />
          <Chip tone="ink">{Object.keys(results).length} marked</Chip>
          <Button
            title={isLast ? "Finish" : "Next"}
            kind="soft"
            size="sm"
            disabled={isLast}
            onPress={() => setIndex(index + 1)}
          />
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: spacing.md, paddingHorizontal: spacing.xxl },
  centerTitle: { fontSize: 20, fontWeight: "600", textAlign: "center" },
  centerBody: { textAlign: "center", lineHeight: 20 },
  header: { paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
  headerRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  qTitle: { fontSize: 18, fontWeight: "600", flex: 1 },
  viewer: { flex: 1, marginHorizontal: spacing.md, borderRadius: 12, overflow: "hidden", backgroundColor: colors.bg2 },
  pdf: { flex: 1, backgroundColor: colors.bg2 },
  fallback: { flex: 1, padding: spacing.lg },
  footer: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.lg, gap: spacing.sm },
  resultCard: { backgroundColor: colors.surface, borderColor: colors.hairline, borderWidth: 1, borderRadius: 12, padding: spacing.md, gap: spacing.sm },
  resultTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  resultLabel: { color: colors.ink3, fontSize: 12, fontWeight: "600", letterSpacing: 0.5 },
  resultMark: { fontFamily: fonts.serif, fontSize: 20, fontWeight: "700" },
  resultPreview: { color: colors.ink2 },
  resultActions: { flexDirection: "row", gap: spacing.sm },
  flex1: { flex: 1 },
  marking: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingVertical: spacing.sm },
  nav: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: spacing.sm },
});
