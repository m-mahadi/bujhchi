import { useCallback, useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";

import { Body, Button, Chip, GroupHeader, ListGroup, ListRow, Loading, Muted, NavBar, Screen, Serif } from "../components/ui";
import { useNav, type ScreenProps } from "../navigation/Navigator";
import { fetchSelfPracticeSession } from "../lib/self-practice/sessions";
import { uploadSelfPracticeAnswer } from "../lib/self-practice/upload";
import { selfPracticeStatus } from "../lib/student/status";
import type { CapturedAnswer } from "../lib/capture/types";
import { spacing } from "../theme/tokens";

interface SessionQuestion {
  question_number: string;
  question_text: string;
  max_marks: number;
}

const SAMPLE_QUESTIONS: SessionQuestion[] = [
  { question_number: "1", question_text: "Define acceleration and state its SI unit.", max_marks: 2 },
  { question_number: "2", question_text: "A car accelerates uniformly from rest. Sketch its velocity–time graph.", max_marks: 4 },
  { question_number: "3", question_text: "A 6.0 m beam pivots at A. A 40 N force acts 0.6 m from A. Find the moment about A.", max_marks: 3 },
  { question_number: "4", question_text: "Explain why the resultant force on a body in equilibrium is zero.", max_marks: 3 },
];

const POLL_INTERVAL_MS = 3000;
const MAX_POLLS = 20; // ~60s

type LocalStatus = "not_started" | "uploaded" | "graded";
type Phase = "processing" | "ready" | "failed" | "sample";

export function SelfPracticeSessionScreen({ params }: ScreenProps) {
  const nav = useNav();
  const sessionId = typeof params.sessionId === "string" ? params.sessionId : undefined;
  const forcedPreview = params.preview === true;
  const label = typeof params.label === "string" ? params.label : "Practice paper";

  const [phase, setPhase] = useState<Phase>(sessionId && !forcedPreview ? "processing" : "sample");
  const [questions, setQuestions] = useState<SessionQuestion[]>(SAMPLE_QUESTIONS);
  const [statuses, setStatuses] = useState<Record<string, LocalStatus>>({});
  const pollsRef = useRef(0);
  // Lets the poll bail the moment the user opts into the sample view, so it can
  // never yank that content away by later flipping to "ready"/"failed".
  const phaseRef = useRef(phase);
  phaseRef.current = phase;

  // Poll real setup status until questions are extracted (setup_complete) or it fails.
  useEffect(() => {
    if (!sessionId || forcedPreview) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const poll = async () => {
      const result = await fetchSelfPracticeSession(sessionId);
      if (!active || phaseRef.current !== "processing") return;
      if (result.ok) {
        if (result.data.setup_status === "setup_complete" && result.data.extracted_questions?.length) {
          setQuestions(
            result.data.extracted_questions.map((q) => ({
              question_number: q.question_number,
              question_text: q.question_text,
              max_marks: q.max_marks,
            })),
          );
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
  }, [sessionId, forcedPreview]);

  const isLive = phase === "ready";

  const onCaptured = useCallback(
    (questionNumber: string, answer: CapturedAnswer) => {
      setStatuses((prev) => ({ ...prev, [questionNumber]: "uploaded" }));
      if (sessionId && isLive) {
        void uploadSelfPracticeAnswer(sessionId, answer).then((result) => {
          setStatuses((prev) => ({ ...prev, [questionNumber]: result.ok ? "uploaded" : "not_started" }));
        });
      } else {
        setTimeout(() => setStatuses((prev) => ({ ...prev, [questionNumber]: "graded" })), 600);
      }
    },
    [sessionId, isLive],
  );

  const capture = (q: SessionQuestion) => {
    nav.navigate("Take", {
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
          <Serif style={styles.processingTitle}>Setting up your paper…</Serif>
          <Muted style={styles.processingBody}>
            Reading the PDF and splitting it into questions. This usually takes under a minute.
          </Muted>
          <Button title="View a sample instead" kind="ghost" onPress={() => setPhase("sample")} />
        </View>
      </Screen>
    );
  }

  if (phase === "failed") {
    return (
      <Screen scroll={false}>
        <NavBar onBack={() => nav.goBack()} backLabel="Practice" />
        <View style={styles.center}>
          <Serif style={styles.processingTitle}>Setup is taking longer than expected</Serif>
          <Muted style={styles.processingBody}>
            The marking service hasn't finished splitting this paper. You can explore a sample paper meanwhile.
          </Muted>
          <Button title="Explore a sample" onPress={() => setPhase("sample")} />
        </View>
      </Screen>
    );
  }

  const answered = Object.keys(statuses).length;

  return (
    <Screen>
      <NavBar onBack={() => nav.goBack()} backLabel="Practice" />
      <View style={styles.body}>
        <View style={styles.chips}>
          <Chip ghost>{label}</Chip>
          {isLive ? <Chip tone="sage">Live</Chip> : <Chip tone="ink">Sample</Chip>}
        </View>
        <Serif style={styles.title}>Answer each question</Serif>
        <Muted>Take a photo of your handwritten answer. Each one is marked on its own.</Muted>

        <View>
          <GroupHeader>{answered} of {questions.length} answered</GroupHeader>
          <ListGroup>
            {questions.map((q, i) => {
              const st = statuses[q.question_number] ?? "not_started";
              const display = selfPracticeStatus(st);
              return (
                <ListRow
                  key={q.question_number}
                  label={`Q${q.question_number} · ${q.max_marks} marks`}
                  sub={q.question_text}
                  last={i === questions.length - 1}
                  trailing={<Chip tone={display.tone}>{display.label}</Chip>}
                  onPress={() => capture(q)}
                />
              );
            })}
          </ListGroup>
        </View>

        <Button
          title="See results"
          full
          disabled={answered === 0}
          onPress={() => nav.navigate("SelfPracticeResult", { sessionId, preview: !isLive, label })}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: spacing.lg, gap: spacing.md, paddingTop: spacing.xs },
  chips: { flexDirection: "row", gap: spacing.sm },
  title: { fontSize: 22, fontWeight: "600", marginTop: spacing.xs },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: spacing.md, paddingHorizontal: spacing.xxl },
  processingTitle: { fontSize: 20, fontWeight: "600", textAlign: "center" },
  processingBody: { textAlign: "center", lineHeight: 20 },
});
