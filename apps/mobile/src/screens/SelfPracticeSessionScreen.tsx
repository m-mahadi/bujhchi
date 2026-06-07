import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Pdf from "react-native-pdf";

import { Body, Button, Chip, Loading, Muted, NavBar, Screen, Serif } from "../components/ui";
import { useNav, type ScreenProps } from "../navigation/Navigator";
import { fetchSelfPracticeSession } from "../lib/self-practice/sessions";
import { uploadSelfPracticeAnswer } from "../lib/self-practice/upload";
import { selfPracticeStatus } from "../lib/student/status";
import type { CapturedAnswer } from "../lib/capture/types";
import { colors, spacing } from "../theme/tokens";

interface SessionQuestion {
  question_number: string;
  question_text: string;
  max_marks: number;
  page_numbers: number[];
}

type LocalStatus = "not_started" | "uploaded" | "graded";

/**
 * The JS navigator only mounts the top screen, so opening the scan screen
 * UNMOUNTS this one — losing local state (current question, answered, loaded
 * paper) and snapping back to Q1 on return. We keep that state in a module-level
 * store keyed by session id so it survives the scan round-trip, and the capture
 * callback (which fires while this screen is unmounted) writes straight to it.
 */
interface SpUiState {
  index: number;
  answered: Record<string, LocalStatus>;
  questions: SessionQuestion[];
  qpUrl: string | null;
  ready: boolean;
}
const SP_UI: Record<string, SpUiState> = {};
function spUi(sessionId: string | undefined): SpUiState {
  const key = sessionId ?? "preview";
  return (SP_UI[key] ??= { index: 0, answered: {}, questions: [], qpUrl: null, ready: false });
}

const POLL_INTERVAL_MS = 3000;
const MAX_POLLS = 40; // ~2 min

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

  // Only poll if we have not already loaded this paper into the store.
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

  const onCaptured = useCallback(
    (questionNumber: string, answer: CapturedAnswer) => {
      // This runs while the screen is UNMOUNTED (scan screen is on top), so write
      // to the store first; the setState calls are harmless no-ops if unmounted
      // and the store is re-read on remount.
      ui.answered[questionNumber] = "uploaded";
      ui.index = Math.min(ui.index + 1, ui.questions.length - 1);
      setStatuses({ ...ui.answered });
      setIndexState(ui.index);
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

  if (phase === "processing") {
    return (
      <Screen scroll={false}>
        <NavBar onBack={() => nav.goBack()} backLabel="Practice" />
        <View style={styles.center}>
          <Loading />
          <Serif style={styles.centerTitle}>Setting up your paper…</Serif>
          <Muted style={styles.centerBody}>
            Reading the PDF and pulling out the questions. This usually takes under a minute.
          </Muted>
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
          <Muted style={styles.centerBody}>
            We couldn&rsquo;t read this paper. Go back and try setting it up again.
          </Muted>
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

  const answered = Object.keys(statuses).length;
  const st = statuses[q.question_number] ?? "not_started";
  const display = selfPracticeStatus(st);
  const page = q.page_numbers[0] ?? 1;
  const isFirst = index === 0;
  const isLast = index === questions.length - 1;

  const openResults = () =>
    nav.navigate("SelfPracticeResult", { sessionId, preview: false, label });

  return (
    <Screen scroll={false}>
      <NavBar
        onBack={() => nav.goBack()}
        backLabel="Practice"
        trailing={
          answered > 0 ? (
            <Pressable hitSlop={8} onPress={openResults}>
              <Text style={styles.resultsLink}>Results</Text>
            </Pressable>
          ) : undefined
        }
      />
      <View style={styles.header}>
        <View style={styles.headerRow}>
          <Serif style={styles.qTitle}>
            Question {q.question_number} · {q.max_marks} marks
          </Serif>
          <Chip tone={display.tone}>{display.label}</Chip>
        </View>
        <Muted>
          {index + 1} of {questions.length} · {answered} answered
        </Muted>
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
          />
        ) : (
          <View style={styles.fallback}>
            <Body>{q.question_text}</Body>
          </View>
        )}
      </View>

      <View style={styles.footer}>
        <Button title="Scan answer" full onPress={() => scanCurrent(q)} />
        <View style={styles.nav}>
          <Button title="Previous" kind="soft" size="sm" disabled={isFirst} onPress={() => setIndex(index - 1)} />
          {isLast ? (
            <Button
              title="See results"
              kind="soft"
              size="sm"
              disabled={answered === 0}
              onPress={() => nav.navigate("SelfPracticeResult", { sessionId, preview: false, label })}
            />
          ) : (
            <Button title="Next" kind="soft" size="sm" onPress={() => setIndex(index + 1)} />
          )}
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: spacing.md, paddingHorizontal: spacing.xxl },
  centerTitle: { fontSize: 20, fontWeight: "600", textAlign: "center" },
  centerBody: { textAlign: "center", lineHeight: 20 },
  header: { paddingHorizontal: spacing.lg, paddingBottom: spacing.sm, gap: 2 },
  headerRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  qTitle: { fontSize: 18, fontWeight: "600", flex: 1 },
  resultsLink: { color: colors.accent, fontSize: 15, fontWeight: "500" },
  viewer: { flex: 1, marginHorizontal: spacing.md, borderRadius: 12, overflow: "hidden", backgroundColor: colors.bg2 },
  pdf: { flex: 1, backgroundColor: colors.bg2 },
  fallback: { flex: 1, padding: spacing.lg },
  footer: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.lg, gap: spacing.sm },
  nav: { flexDirection: "row", justifyContent: "space-between", gap: spacing.sm },
});
