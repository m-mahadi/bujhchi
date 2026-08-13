import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Alert, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import * as DocumentPicker from "expo-document-picker";
import Pdf from "react-native-pdf";

import { ProgressPhrase } from "../../components/ProgressPhrase";
import { QuestionContent } from "../../components/QuestionContent";
import {
  Body,
  Button,
  Card,
  Chip,
  ErrorState,
  GroupHeader,
  ListGroup,
  ListRow,
  Loading,
  Muted,
  NavBar,
  Screen,
  Serif,
} from "../../components/ui";
import {
  createTeacherAssignmentFromBank,
  deliverTeacherAssignment,
  fetchTeacherBankQuestionDetails,
  fetchTeacherBankQuestionPdf,
  fetchTeacherHome,
  fetchTeacherQuestionBankSubjects,
  fetchTeacherQuestionBankTopics,
  generateTeacherQuestionSet,
  type TeacherHomeBatch,
  type TeacherHomeResponse,
  type TeacherQuestionBankDetail,
  type TeacherQuestionBankPreview,
  type TeacherQuestionBankSubject,
  type TeacherQuestionBankTopic,
} from "../../lib/teacher/dashboard";
import {
  formatOwnPaperFileSize,
  uploadTeacherOwnPaperAssignment,
  validateOwnPaperFile,
  type OwnPaperFile,
  type OwnPaperUploadResume,
  type OwnPaperUploadStep,
} from "../../lib/teacher/own-paper";
import { colors, radius, spacing } from "../../theme/tokens";
import { useTeacherNav } from "../TeacherNavigator";

type LoadState =
  | { phase: "loading" }
  | { phase: "error"; message: string }
  | { phase: "ready"; subjects: TeacherQuestionBankSubject[]; home: TeacherHomeResponse };

type Step = "subject" | "topic" | "set" | "preview" | "deliver";
type AssignmentMode = "bank" | "own";

type BusyState =
  | null
  | "topics"
  | "generate"
  | "preview"
  | "create"
  | "deliver"
  | "pdf"
  | "own-create"
  | "own-question"
  | "own-mark"
  | "own-start";

const TOPIC_PHRASES = ["Finding active topics...", "Checking counts...", "Preparing the picker..."];
const GENERATE_PHRASES = ["Choosing unseen questions...", "Balancing marks...", "Checking diagrams..."];
const PREVIEW_PHRASES = ["Loading full text...", "Checking mark schemes...", "Preparing the sheet..."];
const CREATE_PHRASES = ["Freezing the question set...", "Saving assignment...", "Preparing delivery..."];
const DELIVER_PHRASES = ["Opening student slots...", "Freezing the deadline...", "Publishing to the batch..."];
const PDF_PHRASES = ["Signing the paper URL...", "Opening the original question...", "Warming the preview..."];
const OWN_CREATE_PHRASES = ["Creating the draft...", "Checking teacher access...", "Preparing upload slots..."];
const OWN_QUESTION_PHRASES = ["Signing the question paper...", "Uploading the PDF...", "Saving the paper path..."];
const OWN_MARK_PHRASES = ["Signing the mark scheme...", "Uploading the PDF...", "Saving the scheme path..."];
const OWN_START_PHRASES = ["Checking both PDFs...", "Starting extraction...", "Preparing the web review..."];

const DEADLINES = [
  { label: "24h", hours: 24 },
  { label: "48h", hours: 48 },
  { label: "72h", hours: 72 },
  { label: "7d", hours: 168 },
];

function phrasesForBusy(busy: BusyState): readonly string[] {
  switch (busy) {
    case "topics":
      return TOPIC_PHRASES;
    case "generate":
      return GENERATE_PHRASES;
    case "preview":
      return PREVIEW_PHRASES;
    case "create":
      return CREATE_PHRASES;
    case "deliver":
      return DELIVER_PHRASES;
    case "pdf":
      return PDF_PHRASES;
    case "own-create":
      return OWN_CREATE_PHRASES;
    case "own-question":
      return OWN_QUESTION_PHRASES;
    case "own-mark":
      return OWN_MARK_PHRASES;
    case "own-start":
      return OWN_START_PHRASES;
    default:
      return [];
  }
}

function busyForOwnStep(step: Exclude<OwnPaperUploadStep, "validate">): BusyState {
  switch (step) {
    case "create":
      return "own-create";
    case "question_paper":
      return "own-question";
    case "mark_scheme":
      return "own-mark";
    case "start":
      return "own-start";
  }
  return null;
}

function subjectKey(subject: TeacherQuestionBankSubject): string {
  return `${subject.board}:::${subject.subject}`;
}

function questionSourceLabel(question: {
  label: string;
  year: string | null;
  session: string | null;
}): string {
  return [question.label, question.year, question.session].filter(Boolean).join(" - ") || "Question";
}

function preferredBoard(subjects: TeacherQuestionBankSubject[]): string | null {
  const totals = new Map<string, { board: string; subjects: number; questions: number }>();
  for (const subject of subjects) {
    const current = totals.get(subject.board) ?? { board: subject.board, subjects: 0, questions: 0 };
    current.subjects += 1;
    current.questions += subject.question_count;
    totals.set(subject.board, current);
  }
  return [...totals.values()].sort((left, right) => {
    if (right.subjects !== left.subjects) return right.subjects - left.subjects;
    if (right.questions !== left.questions) return right.questions - left.questions;
    return left.board.localeCompare(right.board);
  })[0]?.board ?? null;
}

export function TeacherCreateAssignmentScreen(_props: { params: Record<string, unknown> }) {
  const nav = useTeacherNav();
  const [loadState, setLoadState] = useState<LoadState>({ phase: "loading" });
  const [mode, setMode] = useState<AssignmentMode>("bank");
  const [step, setStep] = useState<Step>("subject");
  const [selectedBoard, setSelectedBoard] = useState<string | null>(null);
  const [selectedSubjectKey, setSelectedSubjectKey] = useState<string | null>(null);
  const [topics, setTopics] = useState<TeacherQuestionBankTopic[]>([]);
  const [selectedTopicId, setSelectedTopicId] = useState<string | null>(null);
  const [count, setCount] = useState(5);
  const [generated, setGenerated] = useState<TeacherQuestionBankPreview[]>([]);
  const [repeatsUsed, setRepeatsUsed] = useState(0);
  const [preview, setPreview] = useState<TeacherQuestionBankDetail[]>([]);
  const [assignmentId, setAssignmentId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [selectedBatchId, setSelectedBatchId] = useState<string | null>(null);
  const [deadlineHours, setDeadlineHours] = useState(48);
  const [deadline, setDeadline] = useState(() => new Date(Date.now() + deadlineHours * 60 * 60 * 1000).toISOString());

  function pickDeadline(hours: number): void {
    setDeadlineHours(hours);
    setDeadline(new Date(Date.now() + hours * 60 * 60 * 1000).toISOString());
  }
  const [busy, setBusy] = useState<BusyState>(null);
  const [error, setError] = useState<string | null>(null);
  const [pdf, setPdf] = useState<{ label: string; url: string } | null>(null);
  const [viewQuestion, setViewQuestion] = useState<{ label: string; text: string } | null>(null);
  const [ownTitle, setOwnTitle] = useState("");
  const [ownSubject, setOwnSubject] = useState("");
  const [questionPaper, setQuestionPaper] = useState<OwnPaperFile | null>(null);
  const [markScheme, setMarkScheme] = useState<OwnPaperFile | null>(null);
  const [ownResume, setOwnResume] = useState<OwnPaperUploadResume | null>(null);
  const [ownSuccess, setOwnSuccess] = useState<{ assignmentId: string; reviewUrl: string } | null>(null);

  const load = useCallback(async () => {
    setLoadState({ phase: "loading" });
    const [subjectsResult, homeResult] = await Promise.all([
      fetchTeacherQuestionBankSubjects(),
      fetchTeacherHome(),
    ]);
    if (!subjectsResult.ok) {
      setLoadState({ phase: "error", message: subjectsResult.message });
      return;
    }
    if (!homeResult.ok) {
      setLoadState({ phase: "error", message: homeResult.message });
      return;
    }
    setLoadState({ phase: "ready", subjects: subjectsResult.data.subjects, home: homeResult.data });
    setSelectedBoard((current) => current ?? preferredBoard(subjectsResult.data.subjects));
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function chooseMode(nextMode: AssignmentMode): void {
    if (busy !== null || nextMode === mode) return;
    setMode(nextMode);
    setError(null);
  }

  async function pickOwnPaper(kind: "question_paper" | "mark_scheme"): Promise<void> {
    if (busy !== null) return;
    setError(null);
    const result = await DocumentPicker.getDocumentAsync({
      type: "application/pdf",
      copyToCacheDirectory: true,
      multiple: false,
    });
    if (result.canceled) return;
    const asset = result.assets[0];
    if (!asset) return;

    const file: OwnPaperFile = {
      uri: asset.uri,
      name: asset.name || (kind === "question_paper" ? "question-paper.pdf" : "mark-scheme.pdf"),
      size: typeof asset.size === "number" ? asset.size : null,
      mimeType: asset.mimeType ?? "application/pdf",
    };
    const validationError = validateOwnPaperFile(file);
    if (validationError) {
      setError(validationError);
      return;
    }

    setOwnSuccess(null);
    if (kind === "question_paper") {
      setQuestionPaper(file);
      setOwnResume((current) => current ? { ...current, completed: { ...current.completed, question_paper: false } } : current);
      return;
    }
    setMarkScheme(file);
    setOwnResume((current) => current ? { ...current, completed: { ...current.completed, mark_scheme: false } } : current);
  }

  async function submitOwnPaper(): Promise<void> {
    if (busy !== null) return;
    if (!ownTitle.trim() || !ownSubject.trim()) {
      setError("Enter a title and subject.");
      return;
    }
    if (!questionPaper || !markScheme) {
      setError("Pick both the question paper and the mark scheme PDFs.");
      return;
    }

    setError(null);
    setOwnSuccess(null);
    const result = await uploadTeacherOwnPaperAssignment(
      {
        title: ownTitle,
        subject: ownSubject,
        questionPaper,
        markScheme,
        resume: ownResume,
      },
      { onStep: (nextStep) => setBusy(busyForOwnStep(nextStep)) },
    );
    setBusy(null);

    if (!result.ok) {
      setOwnResume(result.resume);
      setError(result.message);
      return;
    }

    setOwnResume(result.resume);
    setOwnSuccess({ assignmentId: result.assignmentId, reviewUrl: result.reviewUrl });
  }

  function resetOwnPaper(): void {
    if (busy !== null) return;
    setOwnTitle("");
    setOwnSubject("");
    setQuestionPaper(null);
    setMarkScheme(null);
    setOwnResume(null);
    setOwnSuccess(null);
    setError(null);
  }

  const subjects = useMemo(() => loadState.phase === "ready" ? loadState.subjects : [], [loadState]);
  const home = loadState.phase === "ready" ? loadState.home : null;
  const boardOptions = useMemo(() => [...new Set(subjects.map((subject) => subject.board))], [subjects]);
  const boardSubjects = useMemo(
    () => subjects.filter((subject) => subject.board === selectedBoard),
    [selectedBoard, subjects],
  );
  const selectedSubject = useMemo(
    () => subjects.find((subject) => subjectKey(subject) === selectedSubjectKey) ?? null,
    [selectedSubjectKey, subjects],
  );
  const selectedTopic = useMemo(
    () => topics.find((topic) => topic.id === selectedTopicId) ?? null,
    [selectedTopicId, topics],
  );
  const activeBatches = home?.batches ?? [];
  const selectedBatch = activeBatches.find((batch) => batch.id === selectedBatchId) ?? null;
  const maxCount = selectedTopic ? Math.max(1, Math.min(25, selectedTopic.question_count)) : 25;
  const busyPhrases = phrasesForBusy(busy);
  const ownAssignmentStarted = Boolean(ownResume?.assignmentId || ownSuccess);

  async function chooseSubject(subject: TeacherQuestionBankSubject): Promise<void> {
    if (busy !== null) return;
    setError(null);
    setBusy("topics");
    setSelectedSubjectKey(subjectKey(subject));
    setSelectedTopicId(null);
    setGenerated([]);
    setPreview([]);
    setAssignmentId(null);
    const result = await fetchTeacherQuestionBankTopics({ board: subject.board, subject: subject.subject });
    setBusy(null);
    if (!result.ok) {
      setTopics([]);
      setError(result.message);
      return;
    }
    setTopics(result.data.topics);
    setStep("topic");
  }

  function chooseTopic(topic: TeacherQuestionBankTopic): void {
    const nextMax = Math.max(1, Math.min(25, topic.question_count));
    setError(null);
    setSelectedTopicId(topic.id);
    setCount((current) => Math.max(1, Math.min(nextMax, current)));
    setTitle(`${topic.topic_name} practice`);
    setGenerated([]);
    setPreview([]);
    setAssignmentId(null);
    setStep("set");
  }

  async function generateSet(excludeIds?: string[]): Promise<void> {
    if (!selectedTopicId) {
      setError("Choose a topic first.");
      return;
    }
    setError(null);
    setBusy("generate");
    const result = await generateTeacherQuestionSet({ topicId: selectedTopicId, count, excludeIds });
    setBusy(null);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setGenerated(result.data.questions);
    setRepeatsUsed(result.data.repeatsUsed);
    setPreview([]);
    setAssignmentId(null);
  }

  async function addQuestion(): Promise<void> {
    if (!selectedTopicId || generated.length === 0) return;
    setError(null);
    setBusy("generate");
    const result = await generateTeacherQuestionSet({
      topicId: selectedTopicId,
      count: 1,
      excludeIds: generated.map((question) => question.id),
    });
    setBusy(null);
    if (!result.ok || !result.data.questions[0]) {
      setError(result.ok ? "No replacement question is available." : result.message);
      return;
    }
    setGenerated((current) => [...current, result.data.questions[0]!]);
    setCount((current) => Math.min(maxCount, current + 1));
    setPreview([]);
  }

  function removeQuestion(questionId: string): void {
    if (generated.length <= 1) {
      setError("Keep at least one question, or regenerate the set.");
      return;
    }
    setGenerated((current) => current.filter((question) => question.id !== questionId));
    setCount((current) => Math.max(1, current - 1));
    setPreview([]);
  }

  async function loadPreview(): Promise<void> {
    if (generated.length === 0) {
      setError("Generate a question set first.");
      return;
    }
    setError(null);
    setBusy("preview");
    const result = await fetchTeacherBankQuestionDetails(generated.map((question) => question.id));
    setBusy(null);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setPreview(result.data.questions);
    setStep("preview");
  }

  async function createAssignment(): Promise<void> {
    if (!selectedTopicId || generated.length === 0) {
      setError("Generate a question set first.");
      return;
    }
    setError(null);
    setBusy("create");
    const result = await createTeacherAssignmentFromBank({
      title,
      subject: selectedSubject?.subject ?? "",
      topic_id: selectedTopicId,
      question_ids: generated.map((question) => question.id),
    });
    setBusy(null);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setAssignmentId(result.data.assignment_id);
    setSelectedBatchId((current) => current ?? activeBatches[0]?.id ?? null);
    setStep("deliver");
  }

  async function deliver(): Promise<void> {
    if (!assignmentId || !selectedBatchId) {
      setError("Pick a batch before delivering.");
      return;
    }
    setError(null);
    setBusy("deliver");
    const result = await deliverTeacherAssignment({ assignmentId, batchId: selectedBatchId, deadline });
    setBusy(null);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    Alert.alert("Assignment delivered", `${result.data.submissions_created} student slots opened.`);
    nav.navigate("TeacherResults", { deliveryId: result.data.delivery_id });
  }

  async function openPdf(question: { id: string; label: string; year: string | null; session: string | null }): Promise<void> {
    setBusy("pdf");
    const result = await fetchTeacherBankQuestionPdf(question.id);
    setBusy(null);
    if (!result.ok) {
      Alert.alert("Question PDF unavailable", result.message);
      return;
    }
    setPdf({ label: questionSourceLabel(question), url: result.data.signed_url });
  }

  if (loadState.phase === "loading") {
    return (
      <Screen scroll={false}>
        <NavBar onBack={() => nav.goBack()} backLabel="Work" title="New assignment" />
        <Loading />
      </Screen>
    );
  }

  if (loadState.phase === "error") {
    return (
      <Screen scroll={false}>
        <NavBar onBack={() => nav.goBack()} backLabel="Work" title="New assignment" />
        <ErrorState message={loadState.message} onRetry={() => void load()} />
      </Screen>
    );
  }

  return (
    <Screen keyboardAvoiding>
      <NavBar
        onBack={() => nav.goBack()}
        backLabel="Work"
        title="New assignment"
        subtitle={mode === "bank" ? "Build from the question bank" : "Upload your own paper"}
      />
      <View style={styles.body}>
        <View style={styles.modeRow}>
          <Pressable
            disabled={busy !== null}
            onPress={() => chooseMode("bank")}
            style={[styles.modePill, mode === "bank" && styles.modePillActive, busy !== null && styles.disabled]}
          >
            <Text style={[styles.modeText, mode === "bank" && styles.modeTextActive]}>From question bank</Text>
          </Pressable>
          <Pressable
            disabled={busy !== null}
            onPress={() => chooseMode("own")}
            style={[styles.modePill, mode === "own" && styles.modePillActive, busy !== null && styles.disabled]}
          >
            <Text style={[styles.modeText, mode === "own" && styles.modeTextActive]}>Upload your own paper</Text>
          </Pressable>
        </View>

        {mode === "bank" ? (
          <>
        <View style={styles.stepRail}>
          {(["subject", "topic", "set", "preview", "deliver"] as Step[]).map((item, index) => {
            const active = item === step;
            const stepIndex = (["subject", "topic", "set", "preview", "deliver"] as Step[]).indexOf(step);
            const maxIndex = Math.max(stepIndex, unlockedIndex(assignmentId, preview.length, generated.length, selectedTopicId));
            return (
            <Pressable key={item} onPress={() => setStep(item)} disabled={busy !== null || index > maxIndex}>
                <View style={[styles.stepDot, active && styles.stepDotActive]}>
                  <Text style={[styles.stepDotText, active && styles.stepDotTextActive]}>{index + 1}</Text>
                </View>
              </Pressable>
            );
          })}
        </View>

        {step === "subject" ? (
          <View style={styles.section}>
            <GroupHeader>Board</GroupHeader>
            {boardOptions.length === 0 ? (
              <Card>
                <Serif style={styles.cardTitle}>No active question-bank subjects</Serif>
                <Muted>There are no active subjects available for mobile assignment creation right now.</Muted>
              </Card>
            ) : (
              <View style={styles.pillRow}>
                {boardOptions.map((board) => (
                  <Pressable
                    key={board}
                    disabled={busy !== null}
                    onPress={() => setSelectedBoard(board)}
                    style={[styles.pill, board === selectedBoard && styles.pillActive, busy !== null && styles.disabled]}
                  >
                    <Text style={[styles.pillText, board === selectedBoard && styles.pillTextActive]}>{board}</Text>
                  </Pressable>
                ))}
              </View>
            )}

            <GroupHeader>Subject</GroupHeader>
            <View style={styles.cardGrid}>
              {boardSubjects.length > 0 ? boardSubjects.map((subject) => (
                <Card key={subjectKey(subject)} onPress={busy === null ? () => void chooseSubject(subject) : undefined} style={[styles.subjectCard, busy !== null && styles.disabled]}>
                  <View style={styles.cardTop}>
                    <Serif style={styles.cardTitle}>{subject.subject}</Serif>
                    <Chip tone="accent">{subject.question_count}</Chip>
                  </View>
                  <Muted>{subject.board}</Muted>
                </Card>
              )) : boardOptions.length > 0 ? (
                <Card>
                  <Serif style={styles.cardTitle}>No active subjects on this board</Serif>
                  <Muted>Pick another board or try again later.</Muted>
                </Card>
              ) : null}
            </View>
          </View>
        ) : null}

        {step === "topic" ? (
          <View style={styles.section}>
            <GroupHeader>{topics.length} topics</GroupHeader>
            <ListGroup>
              {topics.length > 0 ? (
                topics.map((topic, index) => (
                  <ListRow
                    key={topic.id}
                    label={topic.topic_name}
                    sub={`${topic.question_count} active questions`}
                    trailing={<Chip ghost>{topic.topic_number}</Chip>}
                    last={index === topics.length - 1}
                    disabled={busy !== null}
                    onPress={() => chooseTopic(topic)}
                  />
                ))
              ) : (
                <ListRow label="No active topics" sub="Pick another subject." last chevron={false} />
              )}
            </ListGroup>
          </View>
        ) : null}

        {step === "set" ? (
          <View style={styles.section}>
            <Card>
              <Muted>{selectedTopic ? selectedTopic.topic_name : "Choose a topic"}</Muted>
              <View style={styles.countRow}>
                <Button title="-" kind="ghost" size="sm" disabled={count <= 1 || busy !== null} onPress={() => setCount((value) => Math.max(1, value - 1))} />
                <Serif style={styles.countValue}>{count}</Serif>
                <Button title="+" kind="ghost" size="sm" disabled={count >= maxCount || busy !== null} onPress={() => setCount((value) => Math.min(maxCount, value + 1))} />
              </View>
              <Muted>{maxCount} max for this topic</Muted>
              <Button title={generated.length ? "Regenerate set" : "Generate set"} full loading={busy === "generate"} disabled={!selectedTopicId || busy !== null} onPress={() => void generateSet()} />
            </Card>

            {generated.length > 0 ? (
              <View style={styles.section}>
                <View style={styles.inlineHeader}>
                  <GroupHeader>{generated.length} questions</GroupHeader>
                  {repeatsUsed > 0 ? <Chip tone="straw">{repeatsUsed} repeats</Chip> : <Chip tone="sage">unseen first</Chip>}
                </View>
                {generated.map((question, index) => (
                  <Card key={question.id}>
                    <View style={styles.cardTop}>
                      <Chip tone="ink">Q{index + 1}</Chip>
                      <Chip tone="accent">{question.maxMarks ?? "--"} marks</Chip>
                    </View>
                    <Serif style={styles.cardTitle}>{questionSourceLabel(question)}</Serif>
                    <Body numberOfLines={4}>{question.preview || question.text}</Body>
                    <View style={styles.buttonRow}>
                      {question.hasDiagram ? (
                        <Button title="PDF" kind="soft" size="sm" style={styles.flex1} disabled={busy !== null} onPress={() => void openPdf(question)} />
                      ) : (
                        <Button
                          title="View"
                          kind="soft"
                          size="sm"
                          style={styles.flex1}
                          disabled={busy !== null}
                          onPress={() => setViewQuestion({ label: questionSourceLabel(question), text: question.text })}
                        />
                      )}
                      <Button title="Remove" kind="ghost" size="sm" style={styles.flex1} disabled={generated.length <= 1 || busy !== null} onPress={() => removeQuestion(question.id)} />
                    </View>
                  </Card>
                ))}
                <View style={styles.buttonRow}>
                  <Button title="Add one" kind="soft" style={styles.flex1} disabled={generated.length >= maxCount || busy !== null} onPress={() => void addQuestion()} />
                  <Button title="Preview" style={styles.flex2} disabled={busy !== null} onPress={() => void loadPreview()} />
                </View>
              </View>
            ) : null}
          </View>
        ) : null}

        {step === "preview" ? (
          <View style={styles.section}>
            <View style={styles.field}>
              <Text style={styles.fieldLabel}>Title</Text>
              <TextInput
                style={styles.input}
                value={title}
                onChangeText={setTitle}
                editable={busy === null}
                placeholder="Assignment title"
                placeholderTextColor={colors.ink4}
                returnKeyType="done"
              />
            </View>
            {preview.map((question, index) => (
              <Card key={question.id}>
                <View style={styles.cardTop}>
                  <Chip tone="ink">Q{index + 1}</Chip>
                  <Chip tone="accent">{question.maxMarks ?? "--"} marks</Chip>
                </View>
                <Serif style={styles.cardTitle}>{questionSourceLabel(question)}</Serif>
                {question.hasDiagram ? <Button title="Open original PDF" kind="soft" size="sm" onPress={() => void openPdf(question)} /> : null}
                <QuestionContent text={question.questionText} />
                <View style={styles.schemeBox}>
                  <Muted>Mark scheme</Muted>
                  <QuestionContent text={question.markSchemeText || "Mark scheme unavailable."} color={colors.ink2} />
                </View>
              </Card>
            ))}
            <Button title="Create assignment" full loading={busy === "create"} disabled={preview.length === 0 || busy !== null} onPress={() => void createAssignment()} />
          </View>
        ) : null}

        {step === "deliver" ? (
          <View style={styles.section}>
            <Card>
              <Serif style={styles.cardTitle}>{title || "Assignment"}</Serif>
              <Muted>{generated.length} questions ready to deliver.</Muted>
            </Card>
            <View>
              <GroupHeader>Batch</GroupHeader>
              <ListGroup>
                {activeBatches.length > 0 ? (
                  activeBatches.map((batch, index) => (
                    <BatchRow
                      key={batch.id}
                      batch={batch}
                      selected={batch.id === selectedBatchId}
                      disabled={busy !== null}
                      last={index === activeBatches.length - 1}
                      onPress={() => setSelectedBatchId(batch.id)}
                    />
                  ))
                ) : (
                  <ListRow label="No active batches" sub="Create a batch before delivering." last chevron={false} />
                )}
              </ListGroup>
            </View>
            <View>
              <GroupHeader>Deadline</GroupHeader>
              <View style={styles.pillRow}>
                {DEADLINES.map((option) => (
                  <Pressable
                    key={option.label}
                    disabled={busy !== null}
                    onPress={() => pickDeadline(option.hours)}
                    style={[styles.pill, option.hours === deadlineHours && styles.pillActive, busy !== null && styles.disabled]}
                  >
                    <Text style={[styles.pillText, option.hours === deadlineHours && styles.pillTextActive]}>{option.label}</Text>
                  </Pressable>
                ))}
              </View>
              <Muted>Due {new Date(deadline).toLocaleString()}</Muted>
            </View>
            <Button title="Deliver assignment" full loading={busy === "deliver"} disabled={!selectedBatch || !assignmentId || busy !== null} onPress={() => void deliver()} />
          </View>
        ) : null}
          </>
        ) : (
          <View style={styles.section}>
            <Card>
              <View style={styles.field}>
                <Text style={styles.fieldLabel}>Title</Text>
                <TextInput
                  style={styles.input}
                  value={ownTitle}
                  onChangeText={setOwnTitle}
                  editable={busy === null && !ownAssignmentStarted}
                  placeholder="Assignment title"
                  placeholderTextColor={colors.ink4}
                  returnKeyType="next"
                />
              </View>
              <View style={styles.field}>
                <Text style={styles.fieldLabel}>Subject</Text>
                <TextInput
                  style={styles.input}
                  value={ownSubject}
                  onChangeText={setOwnSubject}
                  editable={busy === null && !ownAssignmentStarted}
                  placeholder="Physics"
                  placeholderTextColor={colors.ink4}
                  returnKeyType="done"
                />
              </View>
              <Muted>You're responsible for materials you upload.</Muted>
            </Card>

            <View style={styles.section}>
              <GroupHeader>Materials</GroupHeader>
              <OwnPaperFileCard
                title="Question paper PDF"
                file={questionPaper}
                disabled={busy !== null || Boolean(ownSuccess)}
                onPress={() => void pickOwnPaper("question_paper")}
              />
              <OwnPaperFileCard
                title="Mark scheme PDF"
                file={markScheme}
                disabled={busy !== null || Boolean(ownSuccess)}
                onPress={() => void pickOwnPaper("mark_scheme")}
              />
            </View>

            {ownSuccess ? (
              <Card>
                <View style={styles.cardTop}>
                  <Serif style={styles.cardTitle}>Extraction is running</Serif>
                  <Chip tone="sage">Web review</Chip>
                </View>
                <Body>Extraction is running — confirm the questions from the web review screen, then deliver.</Body>
                <Body style={styles.reviewUrl}>{ownSuccess.reviewUrl}</Body>
                <Button title="Create another" kind="soft" full disabled={busy !== null} onPress={resetOwnPaper} />
              </Card>
            ) : (
              <Button
                title={ownResume?.assignmentId ? "Retry failed step" : "Create and start extraction"}
                full
                loading={busy === "own-create" || busy === "own-question" || busy === "own-mark" || busy === "own-start"}
                disabled={!ownTitle.trim() || !ownSubject.trim() || !questionPaper || !markScheme || busy !== null}
                onPress={() => void submitOwnPaper()}
              />
            )}
          </View>
        )}

        {error ? <Body style={styles.error}>{error}</Body> : null}
        {busy && busyPhrases.length > 0 ? (
          <View style={styles.progressRow}>
            <ActivityIndicator color={colors.accent} />
            <ProgressPhrase phrases={busyPhrases} />
          </View>
        ) : null}
      </View>

      <Modal visible={pdf !== null} animationType="slide" onRequestClose={() => setPdf(null)}>
        <View style={styles.pdfRoot}>
          <View style={styles.pdfBar}>
            <Serif style={styles.pdfTitle}>{pdf?.label}</Serif>
            <Button title="Close" kind="ghost" size="sm" onPress={() => setPdf(null)} />
          </View>
          {pdf ? (
            <Pdf
              key={pdf.url}
              source={{ uri: pdf.url, cache: true }}
              trustAllCerts={false}
              style={styles.pdfBody}
              renderActivityIndicator={() => <ActivityIndicator color={colors.accent} />}
              onError={(err) => {
                Alert.alert("Couldn't load PDF", typeof err === "string" ? err : "The question PDF could not be opened.");
                setPdf(null);
              }}
            />
          ) : null}
        </View>
      </Modal>

      <Modal visible={viewQuestion !== null} animationType="slide" onRequestClose={() => setViewQuestion(null)}>
        <View style={styles.pdfRoot}>
          <View style={styles.pdfBar}>
            <Serif style={styles.pdfTitle}>{viewQuestion?.label}</Serif>
            <Button title="Close" kind="ghost" size="sm" onPress={() => setViewQuestion(null)} />
          </View>
          {viewQuestion ? (
            <ScrollView style={styles.textBody}>
              <QuestionContent text={viewQuestion.text} />
            </ScrollView>
          ) : null}
        </View>
      </Modal>
    </Screen>
  );
}

function unlockedIndex(
  assignmentId: string | null,
  previewCount: number,
  generatedCount: number,
  selectedTopicId: string | null,
): number {
  if (assignmentId) return 4;
  if (previewCount > 0) return 3;
  if (generatedCount > 0) return 2;
  if (selectedTopicId) return 2;
  return 0;
}

function BatchRow({ batch, selected, disabled, last, onPress }: { batch: TeacherHomeBatch; selected: boolean; disabled: boolean; last: boolean; onPress: () => void }) {
  return (
    <ListRow
      label={batch.name}
      sub={`${batch.subject} · ${batch.active_enrollment_count} students`}
      trailing={<Chip tone={selected ? "sage" : "ink"}>{selected ? "Selected" : "Pick"}</Chip>}
      last={last}
      disabled={disabled}
      onPress={onPress}
    />
  );
}

function OwnPaperFileCard({
  title,
  file,
  disabled,
  onPress,
}: {
  title: string;
  file: OwnPaperFile | null;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <Card>
      <View style={styles.cardTop}>
        <View style={styles.fileText}>
          <Serif style={styles.cardTitle}>{title}</Serif>
          {file ? (
            <Muted numberOfLines={2}>{file.name} · {formatOwnPaperFileSize(file.size)}</Muted>
          ) : (
            <Muted>PDF only, 20 MB max.</Muted>
          )}
        </View>
        {file ? <Chip tone="sage">Picked</Chip> : <Chip ghost>Needed</Chip>}
      </View>
      <Button
        title={file ? "Replace PDF" : "Pick PDF"}
        kind="soft"
        full
        disabled={disabled}
        onPress={onPress}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: spacing.lg, gap: spacing.xl },
  section: { gap: spacing.md },
  modeRow: {
    flexDirection: "row",
    backgroundColor: colors.surface,
    borderColor: colors.hairline,
    borderWidth: 1,
    borderRadius: radius.row,
    padding: 4,
    gap: 4,
  },
  modePill: {
    flex: 1,
    minHeight: 40,
    borderRadius: radius.row,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.sm,
  },
  modePillActive: { backgroundColor: colors.accent },
  modeText: { color: colors.ink3, fontSize: 12, fontWeight: "700", textAlign: "center" },
  modeTextActive: { color: colors.bg },
  stepRail: { flexDirection: "row", justifyContent: "center", gap: spacing.md },
  stepDot: {
    width: 30,
    height: 30,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.hairlineStrong,
    alignItems: "center",
    justifyContent: "center",
  },
  stepDotActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  stepDotText: { color: colors.ink3, fontSize: 12, fontWeight: "700" },
  stepDotTextActive: { color: colors.bg },
  pillRow: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  pill: {
    borderWidth: 1,
    borderColor: colors.hairlineStrong,
    borderRadius: radius.row,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  pillActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  pillText: { color: colors.ink2, fontSize: 13, fontWeight: "600" },
  pillTextActive: { color: colors.bg },
  disabled: { opacity: 0.45 },
  cardGrid: { gap: spacing.md },
  subjectCard: { gap: spacing.xs },
  cardTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: spacing.md },
  cardTitle: { flex: 1, fontSize: 17, fontWeight: "600" },
  countRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.lg },
  countValue: { minWidth: 46, textAlign: "center", fontSize: 30, fontWeight: "700" },
  inlineHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  buttonRow: { flexDirection: "row", gap: spacing.sm },
  flex1: { flex: 1 },
  flex2: { flex: 2 },
  fileText: { flex: 1, gap: spacing.xs },
  field: { gap: spacing.xs },
  fieldLabel: { color: colors.ink2, fontWeight: "600", fontSize: 12 },
  input: {
    backgroundColor: colors.surface,
    borderColor: colors.hairline,
    borderWidth: 1,
    borderRadius: radius.row,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    color: colors.ink,
    fontSize: 15,
  },
  schemeBox: {
    borderWidth: 1,
    borderColor: colors.hairline,
    borderRadius: radius.row,
    padding: spacing.md,
    gap: spacing.xs,
  },
  reviewUrl: { color: colors.accent, fontWeight: "600" },
  error: { color: colors.clay, textAlign: "center" },
  progressRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm },
  pdfRoot: { flex: 1, backgroundColor: colors.bg },
  pdfBar: {
    paddingTop: 48,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
  },
  pdfTitle: { flex: 1, fontSize: 18, fontWeight: "600" },
  pdfBody: { flex: 1, backgroundColor: colors.bg2 },
  textBody: { flex: 1, backgroundColor: colors.bg, padding: spacing.lg },
});
