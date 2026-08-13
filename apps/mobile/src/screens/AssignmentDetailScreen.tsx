import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Alert, Modal, Pressable, StyleSheet, View } from "react-native";
import Pdf from "react-native-pdf";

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
import { ProgressPhrase } from "../components/ProgressPhrase";
import { useNav, type ScreenProps } from "../navigation/Navigator";
import { fetchStudentDelivery, formatDeadline } from "../lib/student/deliveries";
import type { StudentDeliveryDetailResponse } from "../lib/student/deliveries";
import { fetchStudentQuestionPdf } from "../lib/student/question-pdf";
import { uploadDeliveryAnswer } from "../lib/student/answer-upload";
import { reopenSubmission, submitSubmission } from "../lib/student/submissions";
import { deliveryStatus, hasResults, isOpenForWork } from "../lib/student/status";
import type { CapturedAnswer } from "../lib/capture/types";
import { QuestionContent } from "../components/QuestionContent";
import { colors, radius, spacing } from "../theme/tokens";

type LoadState =
  | { phase: "loading" }
  | { phase: "error"; message: string }
  | { phase: "ready"; detail: StudentDeliveryDetailResponse };

type UploadState = "idle" | "uploading" | "uploaded" | "error";

const TERMINAL_ANSWER_STATUSES = new Set([
  "graded",
  "blank",
  "input_unreadable",
  "system_failure",
]);

const ANSWER_UPLOAD_PHRASES = [
  "Sending the scan...",
  "Saving the pages...",
  "Linking it to this question...",
  "Finishing the upload...",
];

type QuestionPdfState =
  | { phase: "idle" }
  | { phase: "loading" }
  | { phase: "ready"; url: string }
  | { phase: "error"; message: string };


export function AssignmentDetailScreen({ params }: ScreenProps) {
  const nav = useNav();
  const deliveryId = String(params.deliveryId ?? "");
  const [state, setState] = useState<LoadState>({ phase: "loading" });
  const [uploads, setUploads] = useState<Record<string, UploadState>>({});
  const [questionPdfs, setQuestionPdfs] = useState<Record<string, QuestionPdfState>>({});
  // Full-screen PDF viewer: the inline preview can't scroll (it's nested in the
  // screen's ScrollView), so tapping it opens the whole multi-page question here.
  const [fullPdf, setFullPdf] = useState<{ url: string; label: string } | null>(null);
  const [fullPdfError, setFullPdfError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [reopening, setReopening] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async (refresh = false) => {
    if (refresh) {
      setRefreshing(true);
    }
    const result = await fetchStudentDelivery(deliveryId);
    if (result.ok) {
      setState({ phase: "ready", detail: result.data });
    } else {
      setState({ phase: "error", message: result.message });
    }
    setRefreshing(false);
  }, [deliveryId]);

  useEffect(() => {
    setState({ phase: "loading" });
    void load();
  }, [load]);

  useEffect(() => {
    setQuestionPdfs({});
  }, [deliveryId]);

  const detail = state.phase === "ready" ? state.detail : null;
  const open = detail ? isOpenForWork(detail.submission_status) : false;

  useEffect(() => {
    if (!detail) {
      return;
    }

    setUploads((current) => {
      let changed = false;
      const next = { ...current };
      for (const question of detail.questions) {
        if (
          TERMINAL_ANSWER_STATUSES.has(question.answer_status) &&
          next[question.question_number] === "uploaded"
        ) {
          delete next[question.question_number];
          changed = true;
        }
      }
      return changed ? next : current;
    });
  }, [detail]);

  const isAnswered = useCallback(
    (questionNumber: string, serverStatus: string) =>
      uploads[questionNumber] === "uploaded" || (serverStatus !== "not_started" && serverStatus !== "system_failure"),
    [uploads],
  );

  const loadQuestionPdf = useCallback(
    async (submissionAnswerId: string, options?: { force?: boolean }) => {
      if (!submissionAnswerId) {
        return;
      }

      let shouldFetch = true;
      setQuestionPdfs((prev) => {
        const current = prev[submissionAnswerId];
        if (
          !options?.force &&
          (current?.phase === "loading" ||
            current?.phase === "ready" ||
            current?.phase === "error")
        ) {
          shouldFetch = false;
          return prev;
        }
        return { ...prev, [submissionAnswerId]: { phase: "loading" } };
      });

      if (!shouldFetch) {
        return;
      }

      const result = await fetchStudentQuestionPdf(submissionAnswerId);
      if (result.ok) {
        setQuestionPdfs((prev) => ({
          ...prev,
          [submissionAnswerId]: { phase: "ready", url: result.data.signed_url },
        }));
        return;
      }

      setQuestionPdfs((prev) => ({
        ...prev,
        [submissionAnswerId]: { phase: "error", message: result.message },
      }));
    },
    [],
  );

  useEffect(() => {
    if (!detail) {
      return;
    }

    for (const question of detail.questions) {
      if (!question.question_pdf_path || !question.submission_answer_id) {
        continue;
      }

      const current = questionPdfs[question.submission_answer_id];
      if (current && current.phase !== "idle") {
        continue;
      }

      void loadQuestionPdf(question.submission_answer_id);
    }
    // `loadQuestionPdf` self-guards against re-loading already loading/ready PDFs,
    // so we intentionally don't depend on `questionPdfs` (which would re-run this
    // effect on every PDF state change for no benefit).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detail, loadQuestionPdf]);

  const uploadQuestions =
    detail?.questions.filter((q) => (q.response_type ?? "file_upload") === "file_upload") ?? [];
  const answeredCount = uploadQuestions.filter((q) =>
    isAnswered(q.question_number, q.answer_status),
  ).length;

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
        return;
      }
      // Refetch once so the server-confirmed upload state is shown.
      void load();
    },
    [load],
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
      Alert.alert("Handed in", "Your answers are saved. You can reopen before the deadline.");
      setState({ phase: "loading" });
      void load();
    } else {
      Alert.alert("Couldn't submit", result.message);
    }
  };

  const doReopen = async () => {
    if (!detail || reopening) return;
    setReopening(true);
    const result = await reopenSubmission(detail.submission_id);
    setReopening(false);
    if (result.ok) {
      setState({ phase: "loading" });
      void load();
    } else {
      Alert.alert("Couldn't reopen", result.message);
    }
  };

  return (
    <Screen refreshing={refreshing} onRefresh={() => void load(true)}>
      <NavBar onBack={() => nav.goBack()} backLabel="Assignments" />

      {state.phase === "loading" ? <Loading /> : null}
      {state.phase === "error" ? (
        <ErrorState
          message={state.message}
          onRetry={() => {
            setState({ phase: "loading" });
            void load();
          }}
        />
      ) : null}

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
              <Button
                title="Reopen to edit"
                kind="ghost"
                full
                style={styles.gap}
                loading={reopening}
                disabled={reopening}
                onPress={() => void doReopen()}
              />
            </Card>
          ) : null}

          {detail.questions.map((q) => {
            const online = (q.response_type ?? "file_upload") !== "file_upload";
            const up = uploads[q.question_number] ?? "idle";
            const pdfState = q.question_pdf_path
              ? (questionPdfs[q.submission_answer_id] ?? ({ phase: "idle" } as QuestionPdfState))
              : ({ phase: "idle" } as QuestionPdfState);
            const answered = isAnswered(q.question_number, q.answer_status);
            // A successful grade is FINAL: no re-take, no second charge.
            // Scan problems (blank/unreadable/system failure) retry free.
            const graded = q.answer_status === "graded";
            const marked = q.awarded_marks != null;
            // While a re-scan of this answer is in flight, suppress the old
            // terminal verdict (blank/unreadable/system_failure) so the student
            // sees upload progress instead of the stale failure UI.
            const reuploading = up === "uploading" || up === "uploaded";
            const scanIssue =
              !reuploading &&
              (q.answer_status === "blank" || q.answer_status === "input_unreadable");
            const uploaded =
              !marked &&
              (q.answer_status === "uploaded" || up === "uploaded") &&
              up !== "uploading";
            const failed = !reuploading && q.answer_status === "system_failure";
            const markTone: "sage" | "straw" | "clay" =
              q.awarded_marks != null && q.max_marks > 0
                ? q.awarded_marks >= q.max_marks
                  ? "sage"
                  : q.awarded_marks / q.max_marks >= 0.5
                    ? "straw"
                    : "clay"
                : "clay";
            return (
              <Card key={`${q.display_order}-${q.question_number}`}>
                <View style={styles.qTop}>
                  <Chip tone="ink">Q{q.question_number}</Chip>
                  <View style={styles.qTopRight}>
                    {marked ? (
                      <Chip tone={markTone}>
                        {q.awarded_marks}/{q.max_marks}
                      </Chip>
                    ) : answered ? (
                      <Chip tone="straw">{uploaded ? "Uploaded" : "Answered"}</Chip>
                    ) : null}
                    <Chip tone="accent">{q.max_marks} marks</Chip>
                  </View>
                </View>
                {q.question_pdf_path ? (
                  <>
                    {pdfState.phase === "ready" ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`View full question PDF for question ${q.question_number}`}
                        onPress={() =>
                          {
                            setFullPdfError(null);
                            setFullPdf({ url: pdfState.url, label: `Q${q.question_number}` });
                          }
                        }
                      >
                        {/* pointerEvents none: the tap falls through to the Pressable
                            instead of the Pdf swallowing it; the inline render is just a
                            preview of the first page. */}
                        <View pointerEvents="none">
                          <Pdf
                            key={pdfState.url}
                            source={{ uri: pdfState.url, cache: true }}
                            trustAllCerts={false}
                            style={styles.diagramPdf}
                            renderActivityIndicator={() => (
                              <ActivityIndicator color={colors.accent} />
                            )}
                            onError={() =>
                              setQuestionPdfs((prev) => ({
                                ...prev,
                                [q.submission_answer_id]: {
                                  phase: "error",
                                  message: "Could not load the question PDF.",
                                },
                              }))
                            }
                          />
                        </View>
                        <Body style={styles.qNote}>Tap to view the full question</Body>
                      </Pressable>
                    ) : null}

                    {pdfState.phase !== "ready" ? (
                      <>
                        {q.question_text ? <QuestionContent text={q.question_text} /> : null}
                        <Body style={styles.qNote}>
                          {pdfState.phase === "error"
                            ? pdfState.message
                            : "Diagram question. The original paper will load here."}
                        </Body>
                        <Button
                          title={
                            pdfState.phase === "error"
                              ? "Retry question PDF"
                              : pdfState.phase === "loading"
                                ? "Loading question PDF..."
                                : "View question PDF"
                          }
                          kind="soft"
                          full
                          disabled={pdfState.phase === "loading" || !q.submission_answer_id}
                          style={styles.gap}
                          onPress={() =>
                            void loadQuestionPdf(q.submission_answer_id, {
                              force: pdfState.phase === "error",
                            })
                          }
                        />
                      </>
                    ) : null}
                  </>
                ) : (
                  <QuestionContent text={q.question_text} />
                )}

                {online ? (
                  <Muted>Answer this question on the Bujhchi website. This assignment is completed online.</Muted>
                ) : graded ? (
                  q.student_feedback ? (
                    <FeedbackText text={q.student_feedback} />
                  ) : null
                ) : scanIssue ? (
                  <>
                    <Body style={styles.qFail}>
                      {q.answer_status === "blank"
                        ? "This scan looked blank. Make sure the written side faces the camera, then scan again (free)."
                        : "We couldn't read this scan. Try again in good light (free)."}
                    </Body>
                    {open ? (
                      <Button
                        title="Scan again"
                        kind="soft"
                        full
                        onPress={() => openCapture(q.submission_answer_id, q.question_number)}
                      />
                    ) : null}
                  </>
                ) : failed ? (
                  <>
                    <Body style={styles.qFail}>
                      Upload processing failed on our side. Scan this answer again.
                    </Body>
                    {open ? (
                      <Button
                        title="Scan again"
                        kind="soft"
                        full
                        onPress={() => openCapture(q.submission_answer_id, q.question_number)}
                      />
                    ) : null}
                  </>
                ) : uploaded ? (
                  <Muted>Your answer is uploaded. Your teacher will mark it.</Muted>
                ) : open ? (
                  up === "uploading" ? (
                    <View style={styles.uploadingRow}>
                      <ActivityIndicator color={colors.accent} />
                      <ProgressPhrase phrases={ANSWER_UPLOAD_PHRASES} />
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
                {answeredCount} of {uploadQuestions.length} answered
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
        <Body>
          Your uploaded answers are saved for your teacher to mark. You can reopen and edit before the deadline.
        </Body>
        <Card>
          <Row label="Questions answered" value={`${answeredCount} of ${uploadQuestions.length}`} />
          <Divider />
          <Row label="Deadline" value={detail ? formatDeadline(detail.deadline) : "..."} />
        </Card>
        <View style={styles.sheetActions}>
          <Button title="Keep editing" kind="ghost" style={styles.flex1} onPress={() => setConfirming(false)} />
          <Button title="Submit" style={styles.flex2} loading={submitting} onPress={() => void doSubmit()} />
        </View>
      </Sheet>

      <Modal
        visible={fullPdf !== null}
        animationType="slide"
        onRequestClose={() => setFullPdf(null)}
      >
        <View style={styles.pdfModalRoot}>
          <View style={styles.pdfModalBar}>
            <Serif style={styles.pdfModalTitle}>{fullPdf?.label} · question</Serif>
            <Button title="Close" kind="ghost" size="sm" onPress={() => setFullPdf(null)} />
          </View>
          {fullPdf ? (
            fullPdfError ? (
              <ErrorState message={fullPdfError} onRetry={() => setFullPdfError(null)} />
            ) : (
              <Pdf
                key={fullPdf.url}
                source={{ uri: fullPdf.url, cache: true }}
                trustAllCerts={false}
                style={styles.pdfModalPdf}
                renderActivityIndicator={() => <ActivityIndicator color={colors.accent} />}
                onError={() => setFullPdfError("Could not load the question PDF.")}
              />
            )
          ) : null}
        </View>
      </Modal>
    </Screen>
  );
}

function FeedbackText({ text }: { text: string }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <>
      <Body style={styles.qFeedback} numberOfLines={expanded ? undefined : 4}>
        {text}
      </Body>
      <Pressable
        accessibilityRole="button"
        style={styles.feedbackToggle}
        onPress={() => setExpanded((value) => !value)}
      >
        <Body style={styles.feedbackToggleText}>
          {expanded ? "Show less" : "Read full feedback"}
        </Body>
      </Pressable>
    </>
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
  qNote: { color: colors.ink3, fontSize: 13, lineHeight: 19, marginBottom: spacing.sm },
  qResult: { fontWeight: "600", fontSize: 15 },
  qFeedback: { color: colors.ink2, fontSize: 13, lineHeight: 19 },
  feedbackToggle: { paddingVertical: spacing.xs },
  feedbackToggleText: { color: colors.accent, fontSize: 13, fontWeight: "600" },
  qFail: { color: colors.clay, fontSize: 13, lineHeight: 19 },
  diagramPdf: {
    width: "100%",
    height: 420,
    borderRadius: radius.row,
    backgroundColor: colors.bg2,
    marginVertical: spacing.xs,
  },
  pdfModalRoot: { flex: 1, backgroundColor: colors.bg },
  pdfModalBar: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingTop: spacing.xxl + spacing.xl,
    paddingBottom: spacing.sm,
    paddingHorizontal: spacing.lg,
    backgroundColor: colors.bg,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.hairline,
  },
  pdfModalTitle: { fontSize: 18, fontWeight: "600", color: colors.ink },
  pdfModalPdf: { flex: 1, backgroundColor: colors.bg2 },
  uploadingRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, minHeight: 44 },
  submitBar: { gap: spacing.xs, paddingVertical: spacing.sm },
  sheetTitle: { fontSize: 20, fontWeight: "600" },
  sheetActions: { flexDirection: "row", gap: spacing.md },
  flex1: { flex: 1 },
  flex2: { flex: 2 },
  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: spacing.xs },
  rowValue: { color: colors.ink, fontWeight: "500" },
});
