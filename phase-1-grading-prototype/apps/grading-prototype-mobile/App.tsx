import AsyncStorage from "@react-native-async-storage/async-storage";
import * as DocumentPicker from "expo-document-picker";
import { StatusBar } from "expo-status-bar";
import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View
} from "react-native";
import { fetchRunHistory, fetchSubjectProfiles, gradeQuestion, preparePaperSession } from "./src/api-client";
import { createDocumentScanner } from "./src/scanner/document-scanner-port";
import type { DraftScan, GradeRun, PaperSession, PickedFile, QuestionItem, SubjectProfile } from "./src/types";

const scanner = createDocumentScanner();
const fallbackProfiles: SubjectProfile[] = [
  { id: "bangla_4ba0_paper1", label: "Bangla Paper 1", paperCode: "4BA0/01", totalMarks: 100, commonMarkingModes: [], knownExtractionRisks: [] },
  { id: "english_4eb1_paper1", label: "English Language B Paper 1", paperCode: "4EB1/01", totalMarks: 100, commonMarkingModes: [], knownExtractionRisks: [] },
  { id: "maths_b_4mb1_paper1", label: "Mathematics B Paper 1", paperCode: "4MB1/01", totalMarks: 100, commonMarkingModes: [], knownExtractionRisks: [] },
  { id: "physics_4ph1_1p", label: "Physics Paper 1P", paperCode: "4PH1/1P", totalMarks: 110, commonMarkingModes: [], knownExtractionRisks: [] },
  { id: "further_pure_4pm1_paper1", label: "Further Pure Maths Paper 1", paperCode: "4PM1/01", totalMarks: 100, commonMarkingModes: [], knownExtractionRisks: [] }
];

export default function App() {
  const [profiles, setProfiles] = useState<SubjectProfile[]>(fallbackProfiles);
  const [subjectProfile, setSubjectProfile] = useState(fallbackProfiles[2]?.id ?? "maths_b_4mb1_paper1");
  const [questionPaper, setQuestionPaper] = useState<PickedFile | undefined>();
  const [markScheme, setMarkScheme] = useState<PickedFile | undefined>();
  const [paperSession, setPaperSession] = useState<PaperSession | undefined>();
  const [activeIndex, setActiveIndex] = useState(0);
  const [skipped, setSkipped] = useState<Record<string, boolean>>({});
  const [scansByQuestion, setScansByQuestion] = useState<Record<string, DraftScan[]>>({});
  const [lastRun, setLastRun] = useState<GradeRun | undefined>();
  const [history, setHistory] = useState<GradeRun[]>([]);
  const [busy, setBusy] = useState<string | undefined>();
  const [error, setError] = useState<string | undefined>();

  const activeQuestion = paperSession?.questions[activeIndex];
  const activeMatch = activeQuestion ? paperSession?.matches.find((match) => match.questionItemId === activeQuestion.id) : undefined;
  const activeScans = activeQuestion ? scansByQuestion[activeQuestion.id] ?? [] : [];

  useEffect(() => {
    fetchSubjectProfiles().then(setProfiles).catch(() => setProfiles(fallbackProfiles));
    fetchRunHistory().then(setHistory).catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!paperSession) return;
    const key = draftKey(paperSession.id);
    AsyncStorage.getItem(key)
      .then((raw) => {
        if (!raw) return;
        const draft = JSON.parse(raw) as { activeIndex: number; skipped: Record<string, boolean>; scansByQuestion: Record<string, DraftScan[]> };
        setActiveIndex(Math.min(draft.activeIndex ?? 0, paperSession.questions.length - 1));
        setSkipped(draft.skipped ?? {});
        setScansByQuestion(draft.scansByQuestion ?? {});
      })
      .catch(() => undefined);
  }, [paperSession]);

  useEffect(() => {
    if (!paperSession) return;
    AsyncStorage.setItem(draftKey(paperSession.id), JSON.stringify({ activeIndex, skipped, scansByQuestion })).catch(() => undefined);
  }, [activeIndex, skipped, scansByQuestion, paperSession]);

  const completedCount = useMemo(() => {
    if (!paperSession) return 0;
    return paperSession.questions.filter((question) => (scansByQuestion[question.id] ?? []).length > 0).length;
  }, [paperSession, scansByQuestion]);

  async function pickPdf(kind: "qp" | "ms") {
    clearMessage();
    const result = await DocumentPicker.getDocumentAsync({ type: "application/pdf", copyToCacheDirectory: true });
    if (result.canceled || !result.assets[0]) return;
    const asset = result.assets[0];
    const picked = { uri: asset.uri, name: asset.name, mimeType: asset.mimeType ?? "application/pdf" };
    if (kind === "qp") setQuestionPaper(picked);
    else setMarkScheme(picked);
  }

  async function runPaperSetup() {
    if (!questionPaper || !markScheme) {
      setError("Choose both PDFs first.");
      return;
    }
    clearMessage();
    setBusy("Preparing paper session");
    try {
      const session = await preparePaperSession({ subjectProfile, questionPaper, markScheme });
      setPaperSession(session);
      setActiveIndex(0);
      setLastRun(undefined);
    } catch (caught) {
      setError(messageFrom(caught));
    } finally {
      setBusy(undefined);
    }
  }

  async function scanForQuestion(question: QuestionItem) {
    clearMessage();
    setBusy("Opening scanner");
    try {
      const scans = await scanner.scanQuestionAnswer(question.id);
      if (scans.length > 0) {
        setScansByQuestion((current) => ({ ...current, [question.id]: [...(current[question.id] ?? []), ...scans] }));
      }
    } catch (caught) {
      setError(messageFrom(caught));
    } finally {
      setBusy(undefined);
    }
  }

  async function gradeActiveQuestion() {
    if (!paperSession || !activeQuestion) return;
    if (activeScans.length < 1) {
      setError("Add at least one answer scan.");
      return;
    }
    clearMessage();
    setBusy("Grading question");
    try {
      const run = await gradeQuestion({ paperSessionId: paperSession.id, questionItemId: activeQuestion.id, scans: activeScans });
      setLastRun(run);
      setHistory((current) => [run, ...current].slice(0, 20));
    } catch (caught) {
      setError(messageFrom(caught));
    } finally {
      setBusy(undefined);
    }
  }

  function removeScan(questionId: string, scanId: string) {
    setScansByQuestion((current) => ({ ...current, [questionId]: (current[questionId] ?? []).filter((scan) => scan.id !== scanId) }));
  }

  function moveScan(questionId: string, scanId: string, direction: -1 | 1) {
    setScansByQuestion((current) => {
      const scans = [...(current[questionId] ?? [])];
      const index = scans.findIndex((scan) => scan.id === scanId);
      const nextIndex = index + direction;
      if (index < 0 || nextIndex < 0 || nextIndex >= scans.length) return current;
      const [scan] = scans.splice(index, 1);
      if (!scan) return current;
      scans.splice(nextIndex, 0, scan);
      return { ...current, [questionId]: scans };
    });
  }

  function clearMessage() {
    setError(undefined);
  }

  return (
    <SafeAreaView style={styles.root}>
      <StatusBar style="dark" />
      <View style={styles.header}>
        <Text style={styles.title}>Bujhchi Phase -1</Text>
        <Text style={styles.subtitle}>One-question grading prototype</Text>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <Section title="Paper Setup">
          <Text style={styles.label}>Subject profile</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
            {profiles.map((profile) => (
              <Pressable
                key={profile.id}
                onPress={() => setSubjectProfile(profile.id)}
                style={[styles.choice, subjectProfile === profile.id && styles.choiceActive]}
              >
                <Text style={[styles.choiceText, subjectProfile === profile.id && styles.choiceTextActive]}>{profile.paperCode}</Text>
              </Pressable>
            ))}
          </ScrollView>

          <View style={styles.twoColumn}>
            <FileButton label="QP PDF" file={questionPaper} onPress={() => pickPdf("qp")} />
            <FileButton label="MS PDF" file={markScheme} onPress={() => pickPdf("ms")} />
          </View>
          <PrimaryButton label="Prepare Session" disabled={!questionPaper || !markScheme || Boolean(busy)} onPress={runPaperSetup} />
          {paperSession ? (
            <View style={styles.metrics}>
              <Metric label="Questions" value={String(paperSession.questions.length)} />
              <Metric label="OCR cache" value={`${paperSession.cache.ocrCacheHits}/2`} />
              <Metric label="Provider" value={paperSession.questionPaperOcr.provider} />
            </View>
          ) : null}
        </Section>

        {paperSession && activeQuestion ? (
          <>
            <Section title="Question Navigator">
              <View style={styles.progressRow}>
                <Metric label="Answered" value={`${completedCount}/${paperSession.questions.length}`} />
                <Metric label="Skipped" value={String(Object.values(skipped).filter(Boolean).length)} />
                <Metric label="Current" value={activeQuestion.questionNumber} />
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.questionRail}>
                {paperSession.questions.map((question, index) => {
                  const hasScans = (scansByQuestion[question.id] ?? []).length > 0;
                  const isActive = index === activeIndex;
                  return (
                    <Pressable
                      key={question.id}
                      onPress={() => setActiveIndex(index)}
                      style={[styles.questionChip, isActive && styles.questionChipActive, skipped[question.id] && styles.questionChipSkipped, hasScans && styles.questionChipDone]}
                    >
                      <Text style={[styles.questionChipText, isActive && styles.questionChipTextActive]}>{question.questionNumber}</Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
              <View style={styles.navButtons}>
                <SecondaryButton label="Prev" disabled={activeIndex === 0} onPress={() => setActiveIndex((index) => Math.max(0, index - 1))} />
                <SecondaryButton
                  label={skipped[activeQuestion.id] ? "Return" : "Skip"}
                  onPress={() => setSkipped((current) => ({ ...current, [activeQuestion.id]: !current[activeQuestion.id] }))}
                />
                <SecondaryButton disabled={activeIndex >= paperSession.questions.length - 1} label="Next" onPress={() => setActiveIndex((index) => Math.min(paperSession.questions.length - 1, index + 1))} />
              </View>
            </Section>

            <Section title={`Question ${activeQuestion.questionNumber}`}>
              <View style={styles.metrics}>
                <Metric label="Mode" value={activeQuestion.markingMode.replaceAll("_", " ")} />
                <Metric label="QP pages" value={activeQuestion.selectedPages.join(", ")} />
                <Metric label="MS match" value={`${Math.round((activeMatch?.confidence ?? 0) * 100)}%`} />
              </View>
              {activeQuestion.ambiguityFlags.length > 0 || (activeMatch?.ambiguityFlags.length ?? 0) > 0 ? (
                <Text style={styles.warning}>Manual review flagged for OCR slices or matching.</Text>
              ) : null}
              <Text numberOfLines={6} style={styles.sliceText}>{activeQuestion.extractedText}</Text>
            </Section>

            <Section title="Answer Scans">
              <PrimaryButton label="Add Scan" disabled={Boolean(busy)} onPress={() => scanForQuestion(activeQuestion)} />
              {activeScans.length === 0 ? <Text style={styles.empty}>No scans saved for this question.</Text> : null}
              {activeScans.map((scan, index) => (
                <View key={scan.id} style={styles.scanRow}>
                  <View style={styles.scanTextWrap}>
                    <Text style={styles.scanTitle}>{index + 1}. {scan.name}</Text>
                    <Text style={styles.scanMeta}>{scan.mimeType}</Text>
                  </View>
                  <MiniButton label="Up" onPress={() => moveScan(activeQuestion.id, scan.id, -1)} />
                  <MiniButton label="Down" onPress={() => moveScan(activeQuestion.id, scan.id, 1)} />
                  <MiniButton label="Remove" onPress={() => removeScan(activeQuestion.id, scan.id)} />
                </View>
              ))}
              <PrimaryButton label="Grade This Question" disabled={activeScans.length < 1 || Boolean(busy)} onPress={gradeActiveQuestion} />
            </Section>
          </>
        ) : null}

        {lastRun ? (
          <Section title="Grading Result">
            <View style={styles.scoreRow}>
              <Text style={styles.score}>{lastRun.result.score_awarded}/{lastRun.result.score_max}</Text>
              <Text style={styles.status}>{lastRun.result.status}</Text>
            </View>
            <Text style={styles.feedback}>{lastRun.result.student_feedback}</Text>
            <View style={styles.metrics}>
              <Metric label="Confidence" value={`${Math.round(lastRun.result.confidence * 100)}%`} />
              <Metric label="Cost" value={`$${lastRun.result.estimated_cost.estimatedUsd.toFixed(4)}`} />
              <Metric label="Latency" value={`${lastRun.result.latency_ms} ms`} />
            </View>
            <Text style={styles.label}>Weak points</Text>
            {lastRun.result.weak_points.map((point) => <Text key={point} style={styles.bullet}>{point}</Text>)}
            <Text style={styles.label}>Metadata</Text>
            <Text style={styles.meta}>{lastRun.result.model} | {lastRun.result.prompt_version} | {lastRun.result.schema_version}</Text>
          </Section>
        ) : null}

        <Section title="Run History">
          {history.length === 0 ? <Text style={styles.empty}>No local runs yet.</Text> : null}
          {history.slice(0, 6).map((run) => (
            <View key={run.id} style={styles.historyRow}>
              <Text style={styles.historyScore}>{run.result.score_awarded}/{run.result.score_max}</Text>
              <View style={styles.historyTextWrap}>
                <Text style={styles.historyTitle}>{run.result.status}</Text>
                <Text style={styles.scanMeta}>{new Date(run.createdAt).toLocaleString()} | ${run.result.estimated_cost.estimatedUsd.toFixed(4)}</Text>
              </View>
            </View>
          ))}
        </Section>
      </ScrollView>

      {busy ? (
        <View style={styles.busy}>
          <ActivityIndicator color="#0F5C4A" />
          <Text style={styles.busyText}>{busy}</Text>
        </View>
      ) : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </SafeAreaView>
  );
}

function FileButton({ label, file, onPress }: { label: string; file?: PickedFile; onPress: () => void }) {
  return (
    <Pressable style={styles.fileButton} onPress={onPress}>
      <Text style={styles.fileLabel}>{label}</Text>
      <Text numberOfLines={2} style={styles.fileName}>{file?.name ?? "Choose file"}</Text>
    </Pressable>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

function PrimaryButton({ label, disabled, onPress }: { label: string; disabled?: boolean; onPress: () => void }) {
  return (
    <Pressable disabled={disabled} onPress={onPress} style={[styles.primaryButton, disabled && styles.disabled]}>
      <Text style={styles.primaryText}>{label}</Text>
    </Pressable>
  );
}

function SecondaryButton({ label, disabled, onPress }: { label: string; disabled?: boolean; onPress: () => void }) {
  return (
    <Pressable disabled={disabled} onPress={onPress} style={[styles.secondaryButton, disabled && styles.disabled]}>
      <Text style={styles.secondaryText}>{label}</Text>
    </Pressable>
  );
}

function MiniButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={styles.miniButton}>
      <Text style={styles.miniText}>{label}</Text>
    </Pressable>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.metric}>
      <Text style={styles.metricLabel}>{label}</Text>
      <Text numberOfLines={1} style={styles.metricValue}>{value}</Text>
    </View>
  );
}

function draftKey(sessionId: string): string {
  return `bujhchi.phase1.draft.${sessionId}`;
}

function messageFrom(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong.";
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F7F4EA" },
  header: { paddingHorizontal: 20, paddingTop: 18, paddingBottom: 12, backgroundColor: "#F7F4EA", borderBottomWidth: 1, borderBottomColor: "#D9D2C2" },
  title: { fontSize: 27, fontWeight: "800", color: "#14231F", letterSpacing: 0 },
  subtitle: { fontSize: 14, color: "#5D6B66", marginTop: 2, letterSpacing: 0 },
  content: { padding: 14, paddingBottom: 56, gap: 12 },
  section: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#DED8CC", borderRadius: 8, padding: 14, gap: 10 },
  sectionTitle: { fontSize: 17, fontWeight: "800", color: "#14231F", letterSpacing: 0 },
  label: { fontSize: 12, fontWeight: "800", color: "#56635F", textTransform: "uppercase", letterSpacing: 0, marginTop: 4 },
  row: { flexDirection: "row", gap: 8, paddingRight: 10 },
  choice: { minWidth: 92, height: 38, alignItems: "center", justifyContent: "center", paddingHorizontal: 10, borderRadius: 8, borderWidth: 1, borderColor: "#CFC8BA", backgroundColor: "#F7F4EA" },
  choiceActive: { backgroundColor: "#0F5C4A", borderColor: "#0F5C4A" },
  choiceText: { color: "#14231F", fontWeight: "700", fontSize: 12, letterSpacing: 0 },
  choiceTextActive: { color: "#FFFFFF" },
  twoColumn: { flexDirection: "row", gap: 10 },
  fileButton: { flex: 1, minHeight: 76, borderWidth: 1, borderColor: "#CFC8BA", borderRadius: 8, backgroundColor: "#FBFAF6", padding: 10, justifyContent: "space-between" },
  fileLabel: { fontSize: 12, color: "#56635F", fontWeight: "800", letterSpacing: 0 },
  fileName: { fontSize: 13, color: "#14231F", fontWeight: "700", letterSpacing: 0 },
  primaryButton: { minHeight: 46, alignItems: "center", justifyContent: "center", backgroundColor: "#0F5C4A", borderRadius: 8, paddingHorizontal: 14 },
  primaryText: { color: "#FFFFFF", fontSize: 15, fontWeight: "800", letterSpacing: 0 },
  secondaryButton: { flex: 1, minHeight: 42, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "#0F5C4A", borderRadius: 8, paddingHorizontal: 12 },
  secondaryText: { color: "#0F5C4A", fontSize: 14, fontWeight: "800", letterSpacing: 0 },
  disabled: { opacity: 0.45 },
  metrics: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  progressRow: { flexDirection: "row", gap: 8 },
  metric: { minWidth: 96, flex: 1, borderWidth: 1, borderColor: "#E3DED4", borderRadius: 8, padding: 10, backgroundColor: "#FBFAF6" },
  metricLabel: { fontSize: 11, color: "#697570", fontWeight: "800", letterSpacing: 0 },
  metricValue: { fontSize: 14, color: "#14231F", fontWeight: "800", marginTop: 3, letterSpacing: 0 },
  questionRail: { gap: 8, paddingVertical: 2, paddingRight: 10 },
  questionChip: { width: 42, height: 42, borderRadius: 8, borderWidth: 1, borderColor: "#CFC8BA", alignItems: "center", justifyContent: "center", backgroundColor: "#FFFFFF" },
  questionChipActive: { backgroundColor: "#163B51", borderColor: "#163B51" },
  questionChipDone: { borderColor: "#0F5C4A", borderWidth: 2 },
  questionChipSkipped: { backgroundColor: "#FFF2D5" },
  questionChipText: { fontSize: 13, fontWeight: "800", color: "#14231F", letterSpacing: 0 },
  questionChipTextActive: { color: "#FFFFFF" },
  navButtons: { flexDirection: "row", gap: 8 },
  warning: { color: "#8B4B13", fontWeight: "700", backgroundColor: "#FFF2D5", padding: 10, borderRadius: 8, overflow: "hidden", letterSpacing: 0 },
  sliceText: { fontSize: 13, lineHeight: 19, color: "#33413D", backgroundColor: "#FBFAF6", borderRadius: 8, padding: 10, letterSpacing: 0 },
  empty: { color: "#697570", fontStyle: "italic", letterSpacing: 0 },
  scanRow: { flexDirection: "row", alignItems: "center", gap: 6, borderWidth: 1, borderColor: "#E3DED4", borderRadius: 8, padding: 8 },
  scanTextWrap: { flex: 1, minWidth: 0 },
  scanTitle: { color: "#14231F", fontWeight: "800", fontSize: 13, letterSpacing: 0 },
  scanMeta: { color: "#697570", fontSize: 12, marginTop: 2, letterSpacing: 0 },
  miniButton: { minHeight: 32, borderRadius: 7, paddingHorizontal: 8, alignItems: "center", justifyContent: "center", backgroundColor: "#E8F1EE" },
  miniText: { color: "#0F5C4A", fontSize: 12, fontWeight: "800", letterSpacing: 0 },
  scoreRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  score: { fontSize: 38, fontWeight: "900", color: "#14231F", letterSpacing: 0 },
  status: { fontSize: 13, fontWeight: "800", color: "#0F5C4A", backgroundColor: "#E8F1EE", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6, overflow: "hidden", letterSpacing: 0 },
  feedback: { fontSize: 15, lineHeight: 21, color: "#24332F", letterSpacing: 0 },
  bullet: { fontSize: 14, color: "#33413D", paddingVertical: 2, letterSpacing: 0 },
  meta: { fontSize: 12, color: "#56635F", letterSpacing: 0 },
  historyRow: { flexDirection: "row", gap: 10, alignItems: "center", borderWidth: 1, borderColor: "#E3DED4", borderRadius: 8, padding: 10 },
  historyScore: { width: 58, fontSize: 18, fontWeight: "900", color: "#163B51", letterSpacing: 0 },
  historyTextWrap: { flex: 1, minWidth: 0 },
  historyTitle: { fontSize: 14, fontWeight: "800", color: "#14231F", letterSpacing: 0 },
  busy: { position: "absolute", left: 14, right: 14, bottom: 18, minHeight: 48, borderRadius: 8, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#D9D2C2", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10 },
  busyText: { color: "#14231F", fontWeight: "800", letterSpacing: 0 },
  error: { position: "absolute", left: 14, right: 14, bottom: 18, minHeight: 44, padding: 12, borderRadius: 8, backgroundColor: "#F8D7DA", color: "#6E1E27", fontWeight: "800", overflow: "hidden", letterSpacing: 0 }
});
