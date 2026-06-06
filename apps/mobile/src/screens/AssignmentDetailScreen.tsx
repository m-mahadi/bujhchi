import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Alert, StyleSheet, View } from "react-native";

import {
  Body,
  Button,
  Card,
  Chip,
  Divider,
  ErrorState,
  Loading,
  Muted,
  NavBar,
  Screen,
  Serif,
  Sheet,
} from "../components/ui";
import { useNav, type ScreenProps } from "../navigation/Navigator";
import { fetchStudentDelivery, formatDeadline } from "../lib/student/deliveries";
import type { StudentDeliveryDetailResponse } from "../lib/student/deliveries";
import { uploadDeliveryAnswer } from "../lib/student/answer-upload";
import { reopenSubmission, submitSubmission } from "../lib/student/submissions";
import { deliveryStatus, hasResults, isOpenForWork } from "../lib/student/status";
import type { CapturedAnswer } from "../lib/capture/types";
import { colors, spacing, toneFg } from "../theme/tokens";

type LoadState =
  | { phase: "loading" }
  | { phase: "error"; message: string }
  | { phase: "ready"; detail: StudentDeliveryDetailResponse };

type UploadState = "idle" | "uploading" | "uploaded" | "error";

export function AssignmentDetailScreen({ params }: ScreenProps) {
  const nav = useNav();
  const deliveryId = String(params.deliveryId ?? "");
  const [state, setState] = useState<LoadState>({ phase: "loading" });
  const [uploads, setUploads] = useState<Record<string, UploadState>>({});
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    const result = await fetchStudentDelivery(deliveryId);
    if (result.ok) {
      setState({ phase: "ready", detail: result.data });
    } else {
      setState({ phase: "error", message: result.message });
    }
  }, [deliveryId]);

  useEffect(() => {
    setState({ phase: "loading" });
    void load();
  }, [load]);

  const detail = state.phase === "ready" ? state.detail : null;
  const open = detail ? isOpenForWork(detail.submission_status) : false;

  const isAnswered = useCallback(
    (questionNumber: string, serverStatus: string) =>
      uploads[questionNumber] === "uploaded" || (serverStatus !== "not_started" && serverStatus !== "system_failure"),
    [uploads],
  );

  const answeredCount = detail
    ? detail.questions.filter((q) => isAnswered(q.question_number, q.answer_status)).length
    : 0;

  const handleCaptured = useCallback(
    async (submissionAnswerId: string, questionNumber: string, answer: CapturedAnswer) => {
      if (!submissionAnswerId) {
        Alert.alert("Can't upload yet", "This assignment has no answer slot for that question.");
        return;
      }
      setUploads((prev) => ({ ...prev, [questionNumber]: "uploading" }));
      const result = await uploadDeliveryAnswer(submissionAnswerId, answer);
      setUploads((prev) => ({ ...prev, [questionNumber]: result.ok ? "uploaded" : "error" }));
      if (!result.ok) {
        Alert.alert("Upload failed", result.message);
      }
    },
    [],
  );

  const openCapture = (submissionAnswerId: string, questionNumber: string) => {
    nav.navigate("Take", {
      questionNumber,
      assignmentTitle: detail?.assignment_title ?? "",
      onConfirm: (answer: CapturedAnswer) => void handleCaptured(submissionAnswerId, questionNumber, answer),
    });
  };

  const doSubmit = async () => {
    if (!detail) return;
    setSubmitting(true);
    const result = await submitSubmission(detail.submission_id);
    setSubmitting(false);
    setConfirming(false);
    if (result.ok) {
      Alert.alert("Handed in", "Your teacher will see it once grading runs. You can reopen before the deadline.");
      setState({ phase: "loading" });
      void load();
    } else {
      Alert.alert("Couldn't submit", result.message);
    }
  };

  const doReopen = async () => {
    if (!detail) return;
    const result = await reopenSubmission(detail.submission_id);
    if (result.ok) {
      setState({ phase: "loading" });
      void load();
    } else {
      Alert.alert("Couldn't reopen", result.message);
    }
  };

  return (
    <Screen>
      <NavBar onBack={() => nav.goBack()} backLabel="Assignments" />

      {state.phase === "loading" ? <Loading /> : null}
      {state.phase === "error" ? <ErrorState message={state.message} onRetry={() => void load()} /> : null}

      {detail ? (
        <View style={styles.body}>
          <View style={styles.header}>
            <View style={styles.chips}>
              <Chip ghost>{detail.batch_name}</Chip>
              <Chip tone={deliveryStatus(detail.submission_status).tone}>
                {deliveryStatus(detail.submission_status).label}
              </Chip>
            </View>
            <Serif style={styles.title}>{detail.assignment_title}</Serif>
            <Muted>
              {detail.question_count} questions · {detail.total_max_marks} marks · due {formatDeadline(detail.deadline)}
            </Muted>
          </View>

          {hasResults(detail.submission_status) ? (
            <Card>
              <Serif style={styles.resultTitle}>Your results are ready</Serif>
              <Muted>
                {detail.awarded_total != null
                  ? `${detail.awarded_total} / ${detail.total_max_marks} · see per-question feedback.`
                  : "See your marks and feedback for this assignment."}
              </Muted>
              <Button title="View feedback" full style={styles.gap} onPress={() => nav.navigate("Feedback", { deliveryId })} />
            </Card>
          ) : null}

          {detail.submission_status === "submitted" ? (
            <Card>
              <Serif style={styles.resultTitle}>Handed in</Serif>
              <Muted>You can still reopen and edit before the deadline.</Muted>
              <Button title="Reopen to edit" kind="ghost" full style={styles.gap} onPress={() => void doReopen()} />
            </Card>
          ) : null}

          {detail.questions.map((q) => {
            const up = uploads[q.question_number] ?? "idle";
            const answered = isAnswered(q.question_number, q.answer_status);
            return (
              <Card key={`${q.display_order}-${q.question_number}`}>
                <View style={styles.qTop}>
                  <Chip tone="ink">Q{q.question_number}</Chip>
                  <View style={styles.qTopRight}>
                    {answered ? <Chip tone="sage">Answered</Chip> : null}
                    <Chip tone="accent">{q.max_marks} marks</Chip>
                  </View>
                </View>
                <Body style={styles.qText}>{q.question_text}</Body>

                {hasResults(detail.submission_status) && q.awarded_marks != null ? (
                  <Body style={[styles.qResult, { color: toneFg[q.awarded_marks >= q.max_marks ? "sage" : "straw"] }]}>
                    {q.awarded_marks} / {q.max_marks}
                  </Body>
                ) : open ? (
                  up === "uploading" ? (
                    <View style={styles.uploadingRow}>
                      <ActivityIndicator color={colors.accent} />
                      <Muted>Uploading…</Muted>
                    </View>
                  ) : (
                    <Button
                      title={answered ? "Re-take answer" : `Upload answer for Q${q.question_number}`}
                      kind={answered ? "ghost" : "soft"}
                      full
                      onPress={() => openCapture(q.submission_answer_id, q.question_number)}
                    />
                  )
                ) : null}
              </Card>
            );
          })}

          {open ? (
            <View style={styles.submitBar}>
              <Muted>
                {answeredCount} of {detail.question_count} answered
              </Muted>
              <Button
                title="Hand in"
                full
                disabled={answeredCount === 0}
                style={styles.gap}
                onPress={() => setConfirming(true)}
              />
            </View>
          ) : null}
        </View>
      ) : null}

      <Sheet visible={confirming} onClose={() => setConfirming(false)}>
        <Serif style={styles.sheetTitle}>Ready to hand this in?</Serif>
        <Body>You can reopen and edit before the deadline. After that, grading runs.</Body>
        <Card>
          <Row label="Questions answered" value={`${answeredCount} of ${detail?.question_count ?? 0}`} />
          <Divider />
          <Row label="Deadline" value={detail ? formatDeadline(detail.deadline) : "—"} />
        </Card>
        <View style={styles.sheetActions}>
          <Button title="Keep editing" kind="ghost" style={styles.flex1} onPress={() => setConfirming(false)} />
          <Button title="Submit" style={styles.flex2} loading={submitting} onPress={() => void doSubmit()} />
        </View>
      </Sheet>
    </Screen>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Muted>{label}</Muted>
      <Body style={styles.rowValue}>{value}</Body>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: spacing.lg, gap: spacing.md, paddingTop: spacing.xs },
  header: { gap: spacing.sm, paddingBottom: spacing.xs },
  chips: { flexDirection: "row", gap: spacing.sm },
  title: { fontSize: 24, fontWeight: "600", lineHeight: 29 },
  resultTitle: { fontSize: 16, fontWeight: "600" },
  gap: { marginTop: spacing.sm },
  qTop: { flexDirection: "row", gap: spacing.sm, alignItems: "center", justifyContent: "space-between" },
  qTopRight: { flexDirection: "row", gap: spacing.sm, alignItems: "center" },
  qText: { color: colors.ink, fontSize: 16, lineHeight: 24, marginVertical: spacing.xs },
  qResult: { fontWeight: "600", fontSize: 15 },
  uploadingRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, minHeight: 44 },
  submitBar: { gap: spacing.xs, paddingVertical: spacing.sm },
  sheetTitle: { fontSize: 22, fontWeight: "600" },
  sheetActions: { flexDirection: "row", gap: spacing.md },
  flex1: { flex: 1 },
  flex2: { flex: 2 },
  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: spacing.xs },
  rowValue: { color: colors.ink, fontWeight: "500" },
});
