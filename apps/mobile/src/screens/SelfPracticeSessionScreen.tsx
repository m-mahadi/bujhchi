import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import Pdf from "react-native-pdf";

import { Body, Button, Chip, Loading, Muted, NavBar, Screen, Serif } from "../components/ui";
import { ProgressPhrase } from "../components/ProgressPhrase";
import { QuestionContent } from "../components/QuestionContent";
import { useNav, type ScreenProps } from "../navigation/Navigator";
import { deleteSelfPracticeSession, fetchSelfPracticeSession } from "../lib/self-practice/sessions";
import { fetchSelfPracticeResults, type SelfPracticeQuestionResult } from "../lib/self-practice/results";
import { normalizeQuestionPages } from "../lib/self-practice/pages";
import { uploadSelfPracticeAnswer } from "../lib/self-practice/upload";
import type { CapturedAnswer } from "../lib/capture/types";
import { colors, fonts, radius, spacing, toneFg } from "../theme/tokens";

interface SessionQuestion {
  question_number: string;
  question_text: string;
  max_marks: number;
  page_numbers: number[];
}

type LocalStatus = "not_started" | "uploading" | "uploaded" | "upload_failed";

/** Server statuses that mean marking is finished for the current scan. */
const TERMINAL_STATUSES = new Set<SelfPracticeQuestionResult["status"]>([
  "graded",
  "blank",
  "input_unreadable",
  "system_failure",
]);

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
  /** When the current scan of a question started marking (for slow-wait copy). */
  markingSince: Record<string, number>;
  pageIndexByQuestion: Record<string, number>;
  questions: SessionQuestion[];
  qpUrl: string | null;
  ready: boolean;
}
const SP_UI: Record<string, SpUiState> = {};
function spUi(sessionId: string | undefined): SpUiState {
  const key = sessionId ?? "preview";
  return (SP_UI[key] ??= {
    index: 0,
    answered: {},
    results: {},
    markingSince: {},
    pageIndexByQuestion: {},
    questions: [],
    qpUrl: null,
    ready: false,
  });
}

const POLL_INTERVAL_MS = 3000;
// Extraction legitimately takes up to ~5 minutes on long papers; the old 2-minute
// budget showed "setup failed" while the worker was still happily extracting.
const MAX_SETUP_POLLS = 110;
const GRADE_POLL_MS = 4000;
// Hard scans escalate to a stronger model server-side (~up to 4.5 min worst case).
const MAX_GRADE_POLLS = 80;
const LONG_WAIT_MS = 45_000;

const SELF_PRACTICE_SETUP_PHRASES = [
  "Reading the question paper...",
  "Finding question boundaries...",
  "Pairing mark-scheme points...",
  "Building your practice view...",
];

const SELF_PRACTICE_MARKING_PHRASES = [
  "Reading your handwriting...",
  "Checking the mark scheme...",
  "Looking for method marks...",
  "Writing the feedback...",
];

const SELF_PRACTICE_LONG_MARKING_PHRASES = [
  "Still checking the answer...",
  "Trying the slower path...",
  "Looking at the tricky bits...",
  "Keeping the mark safe...",
];

type Phase = "processing" | "slow_setup" | "setup_error" | "ready" | "failed";

export function SelfPracticeSessionScreen({ params }: ScreenProps) {
  const nav = useNav();
  const sessionId = typeof params.sessionId === "string" ? params.sessionId : undefined;
  const label = typeof params.label === "string" ? params.label : "Practice paper";
  const ui = spUi(sessionId);

  const [phase, setPhase] = useState<Phase>(ui.ready ? "ready" : "processing");
  const [questions, setQuestions] = useState<SessionQuestion[]>(ui.questions);
  const [qpUrl, setQpUrl] = useState<string | null>(ui.qpUrl);
  const [index, setIndexState] = useState(ui.index);
  const [pageIndexByQuestion, setPageIndexByQuestion] = useState<Record<string, number>>(() => ({ ...ui.pageIndexByQuestion }));
  const [statuses, setStatuses] = useState<Record<string, LocalStatus>>(() => ({ ...ui.answered }));
  const [results, setResults] = useState<Record<string, SelfPracticeQuestionResult>>(() => ({ ...ui.results }));
  const [numPages, setNumPages] = useState(0);
  const [setupNonce, setSetupNonce] = useState(0);
  const [gradeNonce, setGradeNonce] = useState(0);
  const [gradeStuck, setGradeStuck] = useState(false);
  const [setupError, setSetupError] = useState<string | null>(null);
  const [resultError, setResultError] = useState<string | null>(null);
  const [pdfError, setPdfError] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [, setTick] = useState(0);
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

  const setQuestionPageIndex = useCallback(
    (questionNumber: string, next: number) => {
      ui.pageIndexByQuestion[questionNumber] = Math.max(0, next);
      setPageIndexByQuestion({ ...ui.pageIndexByQuestion });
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
        setSetupError(null);
        if (result.data.setup_status === "setup_complete") {
          if (!result.data.extracted_questions?.length) {
            setSetupError("No questions were found in this PDF. Delete it and try a clearer question paper.");
            setPhase("failed");
            return;
          }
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
      } else {
        setSetupError(result.message);
        setPhase("setup_error");
        return;
      }
      pollsRef.current += 1;
      if (pollsRef.current >= MAX_SETUP_POLLS) {
        // Don't claim failure — the worker may still be extracting. Offer to
        // keep checking instead of dead-ending the student.
        setPhase("slow_setup");
        return;
      }
      timer = setTimeout(() => void poll(), POLL_INTERVAL_MS);
    };
    void poll();
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
    };
  }, [sessionId, ui, setupNonce]);

  // Load grades: fetch the FULL result set immediately on mount (so results never
  // disappear on return), then keep polling while any answer is still awaiting a
  // grade. A question that is locally "uploading" ignores stale terminal rows
  // from before its re-scan finalized; once "uploaded", the next terminal row
  // seen is the fresh verdict.
  useEffect(() => {
    if (!sessionId) return;
    let active = true;
    let attempts = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const tick = async () => {
      const res = await fetchSelfPracticeResults(sessionId);
      if (!active) return;
      if (res.ok) {
        setResultError(null);
        const map: Record<string, SelfPracticeQuestionResult> = {};
        let answeredChanged = false;
        for (const r of res.data) {
          if (!TERMINAL_STATUSES.has(r.status)) continue;
          const local = ui.answered[r.question_number];
          if (local === "uploading") continue; // stale pre-finalize status
          map[r.question_number] = r;
          if (local === "uploaded") {
            delete ui.answered[r.question_number];
            delete ui.markingSince[r.question_number];
            answeredChanged = true;
          }
        }
        ui.results = map;
        setResults(map);
        // Only touch `statuses` when an answer actually settled — this effect
        // depends on it, so an unconditional set would re-arm the poll forever
        // and the attempt budget would never be reached.
        if (answeredChanged) setStatuses({ ...ui.answered });
      } else {
        setResultError(res.message);
      }
      attempts += 1;
      const stillPending = Object.keys(ui.answered).some(
        (qn) =>
          (ui.answered[qn] === "uploaded" || ui.answered[qn] === "uploading") && !ui.results[qn],
      );
      if (!stillPending) return;
      if (attempts >= MAX_GRADE_POLLS) {
        if (active) setGradeStuck(true);
        return;
      }
      timer = setTimeout(() => void tick(), GRADE_POLL_MS);
    };
    void tick();
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
    };
  }, [sessionId, statuses, ui, gradeNonce]);

  // Light ticker so the "still marking…" copy can switch after a long wait.
  useEffect(() => {
    if (phase !== "ready") return;
    const anyPending = Object.values(statuses).some((s) => s === "uploading" || s === "uploaded");
    if (!anyPending) return;
    const interval = setInterval(() => setTick((t) => t + 1), 5000);
    return () => clearInterval(interval);
  }, [phase, statuses]);

  const onCaptured = useCallback(
    (questionNumber: string, answer: CapturedAnswer) => {
      ui.answered[questionNumber] = "uploading";
      ui.markingSince[questionNumber] = Date.now();
      delete ui.results[questionNumber];
      setStatuses({ ...ui.answered });
      setResults({ ...ui.results });
      if (sessionId) {
        void uploadSelfPracticeAnswer(sessionId, answer).then((result) => {
          ui.answered[questionNumber] = result.ok ? "uploaded" : "upload_failed";
          setStatuses({ ...ui.answered });
          setGradeStuck(false);
          if (!result.ok) setResultError(result.message);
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

  // With a question number → that question's report only; without → the
  // whole-paper summary (Finish button and the "n marked" chip).
  const openReport = (questionNumber?: string) =>
    nav.navigate("SelfPracticeResult", {
      sessionId,
      preview: false,
      label,
      ...(questionNumber ? { focusQuestion: questionNumber } : {}),
    });

  const deletePaper = useCallback(async () => {
    if (!sessionId) {
      nav.goBack();
      return;
    }
    setDeleting(true);
    const result = await deleteSelfPracticeSession(sessionId);
    setDeleting(false);
    if (!result.ok) {
      Alert.alert("Couldn't delete", result.message);
      return;
    }
    delete SP_UI[sessionId];
    nav.goBack();
  }, [nav, sessionId]);

  const retrySetup = () => {
    pollsRef.current = 0;
    setSetupError(null);
    setPhase("processing");
    setSetupNonce((n) => n + 1);
  };

  const confirmDelete = () => {
    Alert.alert("Delete this paper?", "It will be removed from your list. This can't be undone.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: () => void deletePaper(),
      },
    ]);
  };

  if (phase === "processing") {
    return (
      <Screen scroll={false}>
        <NavBar onBack={() => nav.goBack()} backLabel="Practice" />
        <View style={styles.center}>
          <Loading />
          <Serif style={styles.centerTitle}>Setting up your paper…</Serif>
          <ProgressPhrase phrases={SELF_PRACTICE_SETUP_PHRASES} style={styles.centerBody} />
          <Muted style={styles.centerHint}>Long papers can take a few minutes.</Muted>
        </View>
      </Screen>
    );
  }

  if (phase === "slow_setup") {
    return (
      <Screen scroll={false}>
        <NavBar onBack={() => nav.goBack()} backLabel="Practice" />
        <View style={styles.center}>
          <Serif style={styles.centerTitle}>Still working on it…</Serif>
          <Muted style={styles.centerBody}>
            This paper is taking longer than usual to set up. It usually finishes — you can keep
            checking, or come back later from Your papers.
          </Muted>
          <Button
            title="Keep checking"
            onPress={retrySetup}
          />
          <Button title="Back to practice" kind="ghost" onPress={() => nav.goBack()} />
          <Button title="Delete this paper" kind="plain" loading={deleting} onPress={confirmDelete} />
        </View>
      </Screen>
    );
  }

  if (phase === "setup_error") {
    return (
      <Screen scroll={false}>
        <NavBar onBack={() => nav.goBack()} backLabel="Practice" />
        <View style={styles.center}>
          <Serif style={styles.centerTitle}>Couldn't check this paper</Serif>
          <Muted style={styles.centerBody}>
            {setupError ?? "Check your connection and try again."}
          </Muted>
          <Button title="Try again" onPress={retrySetup} />
          <Button title="Back to practice" kind="ghost" onPress={() => nav.goBack()} />
          <Button title="Delete this paper" kind="plain" loading={deleting} onPress={confirmDelete} />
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
            {setupError ?? "We couldn’t read this paper. Delete it, then set it up again with a clearer PDF."}
          </Muted>
          <Button title="Delete this paper" loading={deleting} onPress={confirmDelete} />
          <Button title="Open Library" kind="ghost" onPress={() => nav.switchTab("library")} />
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
  const questionPages = normalizeQuestionPages(q.page_numbers, numPages);
  const pageIndex = Math.min(pageIndexByQuestion[q.question_number] ?? 0, questionPages.length - 1);
  const page = questionPages[pageIndex] ?? 1;
  const isFirst = index === 0;
  const isLast = index === questions.length - 1;
  const gradedCount = Object.values(results).filter((r) => r.status === "graded").length;
  const marking = status === "uploading" || status === "uploaded";
  const longWait =
    marking && Date.now() - (ui.markingSince[q.question_number] ?? Date.now()) > LONG_WAIT_MS;
  const scoreTone =
    result == null || result.awarded_marks == null
      ? "ink"
      : result.awarded_marks >= result.max_marks
        ? "sage"
        : result.max_marks > 0 && result.awarded_marks / result.max_marks >= 0.5
          ? "straw"
          : "clay";

  const dotColor = (qn: string): string => {
    const r = ui.results[qn];
    if (r?.status === "graded") return colors.sage;
    if (r) return colors.clay; // blank / unreadable / failed
    const s = ui.answered[qn];
    if (s === "uploading" || s === "uploaded") return colors.straw;
    if (s === "upload_failed") return colors.clay;
    return colors.hairlineStrong;
  };

  const failureCopy =
    result?.status === "blank"
      ? {
          title: "No answer found",
          body: "This scan looks blank. Make sure the written side faces the camera, then scan again.",
        }
      : result?.status === "input_unreadable"
        ? {
            title: "We couldn't read this scan",
            body: "Try again in good light — keep the page flat and let your writing fill the frame.",
          }
        : result?.status === "system_failure"
          ? {
              title: "Marking failed",
              body: "Something went wrong on our side. Scan again to retry — it usually works the second time.",
            }
          : null;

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
        <View style={styles.dots}>
          {questions.map((qq, i) => (
            <Pressable key={qq.question_number} hitSlop={6} onPress={() => setIndex(i)}>
              <View
                style={[
                  styles.dot,
                  { backgroundColor: dotColor(qq.question_number) },
                  i === index && styles.dotCurrent,
                ]}
              />
            </Pressable>
          ))}
        </View>
      </View>

      <View style={styles.viewer}>
        {qpUrl && !pdfError ? (
          <Pdf
            key={qpUrl}
            source={{ uri: qpUrl, cache: true }}
            page={page}
            trustAllCerts={false}
            style={styles.pdf}
            renderActivityIndicator={() => <Loading />}
            onLoadComplete={(n) => setNumPages(n)}
            onError={() => setPdfError(true)}
          />
        ) : (
          <View style={styles.fallback}>
            {pdfError ? (
              <View style={styles.pdfError}>
                <Body style={styles.pdfErrorTitle}>Couldn't load the paper PDF.</Body>
                <Muted>The question text is below. Try the PDF again if you need the original page.</Muted>
                <Button title="Retry PDF" kind="soft" size="sm" onPress={() => setPdfError(false)} />
              </View>
            ) : null}
            <QuestionContent text={q.question_text} />
          </View>
        )}
      </View>

      {questionPages.length > 1 ? (
        <View style={styles.pageNav}>
          <Button
            title="Prev page"
            kind="soft"
            size="sm"
            disabled={pageIndex === 0}
            onPress={() => setQuestionPageIndex(q.question_number, pageIndex - 1)}
          />
          <Muted>Page {pageIndex + 1} of {questionPages.length} · PDF {page}</Muted>
          <Button
            title="Next page"
            kind="soft"
            size="sm"
            disabled={pageIndex === questionPages.length - 1}
            onPress={() => setQuestionPageIndex(q.question_number, pageIndex + 1)}
          />
        </View>
      ) : null}

      <View style={styles.footer}>
        {resultError ? (
          <View style={[styles.resultCard, styles.warnCard]}>
            <Text style={styles.resultLabel}>Couldn't update marking</Text>
            <Body style={styles.resultPreview}>{resultError}</Body>
            <Button
              title="Check again"
              kind="soft"
              size="sm"
              onPress={() => {
                setResultError(null);
                setGradeStuck(false);
                setGradeNonce((n) => n + 1);
              }}
            />
          </View>
        ) : null}
        {result?.status === "graded" ? (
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
              <Button
                title="See report"
                size="sm"
                style={styles.flex1}
                onPress={() => openReport(q.question_number)}
              />
              <Button title="Scan again" kind="soft" size="sm" style={styles.flex1} onPress={() => scanCurrent(q)} />
            </View>
          </View>
        ) : failureCopy ? (
          <View style={[styles.resultCard, styles.failCard]}>
            <Text style={[styles.resultLabel, { color: colors.clay }]}>{failureCopy.title}</Text>
            <Body style={styles.resultPreview}>{failureCopy.body}</Body>
            <Button title="Scan again" size="sm" full onPress={() => scanCurrent(q)} />
          </View>
        ) : status === "upload_failed" ? (
          <View style={[styles.resultCard, styles.failCard]}>
            <Text style={[styles.resultLabel, { color: colors.clay }]}>Upload didn&rsquo;t finish</Text>
            <Body style={styles.resultPreview}>
              Check your connection, then scan this answer again.
            </Body>
            <Button title="Scan again" size="sm" full onPress={() => scanCurrent(q)} />
          </View>
        ) : marking && gradeStuck ? (
          <View style={styles.resultCard}>
            <Text style={styles.resultLabel}>Taking longer than usual</Text>
            <Body style={styles.resultPreview}>
              Marking hasn&rsquo;t come back yet. Check again in a moment, or scan a fresh photo.
            </Body>
            <View style={styles.resultActions}>
              <Button
                title="Check again"
                size="sm"
                style={styles.flex1}
                onPress={() => {
                  setGradeStuck(false);
                  setGradeNonce((n) => n + 1);
                }}
              />
              <Button title="Scan again" kind="soft" size="sm" style={styles.flex1} onPress={() => scanCurrent(q)} />
            </View>
          </View>
        ) : marking ? (
          <View style={styles.marking}>
            <Loading />
            <ProgressPhrase
              phrases={longWait ? SELF_PRACTICE_LONG_MARKING_PHRASES : SELF_PRACTICE_MARKING_PHRASES}
              style={styles.flex1}
            />
          </View>
        ) : (
          <Button title="Scan answer" full onPress={() => scanCurrent(q)} />
        )}

        <View style={styles.nav}>
          <Button title="Previous" kind="soft" size="sm" disabled={isFirst} onPress={() => setIndex(index - 1)} />
          <Pressable onPress={() => openReport()} hitSlop={6}>
            <Chip tone={gradedCount > 0 ? "sage" : "ink"}>{gradedCount} marked</Chip>
          </Pressable>
          <Button
            title={isLast ? "Finish" : "Next"}
            kind={isLast ? "accent" : "soft"}
            size="sm"
            onPress={() => (isLast ? openReport() : setIndex(index + 1))}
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
  centerHint: { textAlign: "center" },
  header: { paddingHorizontal: spacing.lg, paddingBottom: spacing.sm, gap: spacing.sm },
  headerRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  qTitle: { fontSize: 17, fontWeight: "600", flex: 1 },
  dots: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, alignItems: "center" },
  dot: { width: 8, height: 8, borderRadius: radius.pill },
  dotCurrent: {
    width: 12,
    height: 12,
    borderWidth: 1.5,
    borderColor: colors.ink,
  },
  viewer: { flex: 1, marginHorizontal: spacing.md, borderRadius: radius.card, overflow: "hidden", backgroundColor: colors.bg2 },
  pageNav: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.sm, paddingHorizontal: spacing.lg, paddingTop: spacing.sm },
  pdf: { flex: 1, backgroundColor: colors.bg2 },
  fallback: { flex: 1, padding: spacing.lg },
  pdfError: { backgroundColor: colors.surface, borderColor: colors.clay, borderRadius: radius.row, borderWidth: 1, gap: spacing.sm, marginBottom: spacing.md, padding: spacing.md },
  pdfErrorTitle: { color: colors.ink, fontWeight: "600" },
  footer: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.lg, gap: spacing.sm },
  resultCard: { backgroundColor: colors.surface, borderColor: colors.hairline, borderWidth: 1, borderRadius: radius.row, padding: spacing.md, gap: spacing.sm },
  failCard: { borderColor: colors.clay },
  warnCard: { borderColor: colors.straw },
  resultTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  resultLabel: { color: colors.ink3, fontSize: 12, fontWeight: "600", letterSpacing: 0.8 },
  resultMark: { fontFamily: fonts.serif, fontSize: 20, fontWeight: "700" },
  resultPreview: { color: colors.ink2 },
  resultActions: { flexDirection: "row", gap: spacing.sm },
  flex1: { flex: 1 },
  marking: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingVertical: spacing.sm },
  nav: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: spacing.sm },
});
