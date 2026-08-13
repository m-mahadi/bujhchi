"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { formatQuestionSourceLabel } from "../../../../lib/question-content/question-text";
import type {
  QuestionBankSubject,
  QuestionBankTopic,
  TopicQuestion,
} from "../../../../lib/teacher/question-bank";
import {
  createAssignment,
  createAssignmentFromBank,
  getBankQuestionPdfUrlAction,
  listTopicQuestionsAction,
  listTopicsAction,
  loadBankQuestionDetails,
  markAssignmentReadyForReview,
  prepareMaterialUpload,
  type QuestionBankDetail,
} from "./actions";
import styles from "./new-assignment.module.css";

type CreationMode = "bank" | "own";
type StepId = "subject" | "topic" | "generate" | "preview";
type StepDefinition = { id: StepId; label: string };
type Props = { subjects: QuestionBankSubject[] };

const STEPS: StepDefinition[] = [
  { id: "subject", label: "Board + subject" },
  { id: "topic", label: "Topic" },
  { id: "generate", label: "Browse" },
  { id: "preview", label: "Preview" },
];
const HISTORY_STEP_KEY = "questionBankStep";

const TOPIC_PROGRESS_PHRASES = [
  "Finding active topics...",
  "Checking question counts...",
  "Preparing the picker...",
];

const BROWSE_PROGRESS_PHRASES = [
  "Loading questions...",
  "Checking your history...",
  "Preparing the browser...",
];

const PREVIEW_PROGRESS_PHRASES = [
  "Loading full question text...",
  "Checking mark schemes...",
  "Preparing the paper sheet...",
];

const UPLOAD_PROGRESS_PHRASES = [
  "Preparing private upload...",
  "Sending PDFs...",
  "Starting extraction...",
];

const CREATE_PROGRESS_PHRASES = [
  "Freezing the question set...",
  "Saving the assignment...",
  "Opening delivery setup...",
];

const QUESTION_PDF_PROGRESS_PHRASES = [
  "Opening the original paper...",
  "Signing the PDF URL...",
  "Warming the preview...",
];

function progressPhrases(progress: string | null): readonly string[] {
  const value = progress?.toLowerCase() ?? "";
  if (value.includes("topic")) return TOPIC_PROGRESS_PHRASES;
  if (value.includes("preview")) return PREVIEW_PROGRESS_PHRASES;
  if (value.includes("upload") || value.includes("extraction")) return UPLOAD_PROGRESS_PHRASES;
  if (value.includes("creating assignment")) return CREATE_PROGRESS_PHRASES;
  return BROWSE_PROGRESS_PHRASES;
}

function useRotatingPhrase(active: boolean, phrases: readonly string[], intervalMs = 1400): string {
  const [index, setIndex] = useState(0);

  useEffect(() => {
    setIndex(0);
    if (!active || phrases.length <= 1) return;
    const interval = window.setInterval(() => {
      setIndex((current) => current + 1);
    }, intervalMs);
    return () => window.clearInterval(interval);
  }, [active, intervalMs, phrases]);

  return phrases[index % phrases.length] ?? "Working...";
}

function useRotatingProgressPhrase(progress: string | null): string {
  return useRotatingPhrase(Boolean(progress), progressPhrases(progress));
}

function RotatingProgressText({ phrases }: { phrases: readonly string[] }) {
  const phrase = useRotatingPhrase(true, phrases);
  return <span>{phrase}</span>;
}

function subjectKey(board: string, subject: string): string {
  return `${board}:::${subject}`;
}

function splitSubjectKey(value: string): { board: string; subject: string } {
  const [board = "", subject = ""] = value.split(":::");
  return { board, subject };
}

function subjectDisplayName(board: string, subject: string): string {
  if (board !== "Cambridge") return subject;
  if (subject === "Mathematics") return "Mathematics (Math D)";
  if (subject === "Further Mathematics") return "Additional Mathematics";
  return subject;
}

function defaultTitle(topic: QuestionBankTopic | null): string {
  return topic ? `${topic.topic_name} practice` : "";
}

function stepIndex(stepId: StepId): number {
  return STEPS.findIndex((step) => step.id === stepId);
}

function preferredBoard(subjects: QuestionBankSubject[]): string | null {
  const totals = new Map<string, { board: string; subjectCount: number; questionCount: number }>();
  for (const subject of subjects) {
    const current = totals.get(subject.board) ?? {
      board: subject.board,
      subjectCount: 0,
      questionCount: 0,
    };
    current.subjectCount += 1;
    current.questionCount += subject.question_count;
    totals.set(subject.board, current);
  }
  const winner = [...totals.values()].sort((left, right) => {
    if (right.subjectCount !== left.subjectCount) return right.subjectCount - left.subjectCount;
    if (right.questionCount !== left.questionCount) return right.questionCount - left.questionCount;
    return left.board.localeCompare(right.board);
  })[0];
  return winner?.board ?? null;
}

function furthestUnlockedStep(args: {
  selectedSubjectKey: string | null;
  selectedTopicId: string | null;
  previewQuestions: QuestionBankDetail[];
}): StepId {
  if (args.previewQuestions.length > 0) return "preview";
  if (args.selectedTopicId) return "generate";
  if (args.selectedSubjectKey) return "topic";
  return "subject";
}

function marksLabel(value: number | null): string {
  return value === null ? "—" : `${value} marks`;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024)).toLocaleString()} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function encodeStoragePath(bucket: string, path: string): string {
  return [bucket, ...path.split("/")].map((part) => encodeURIComponent(part)).join("/");
}

async function uploadMaterialToSignedUrl(input: {
  bucket: string;
  path: string;
  token: string;
  file: File;
}): Promise<void> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "");
  if (!supabaseUrl) throw new Error("Could not prepare the upload URL. Please retry.");
  const uploadUrl = `${supabaseUrl}/storage/v1/object/upload/sign/${encodeStoragePath(
    input.bucket,
    input.path,
  )}?token=${encodeURIComponent(input.token)}`;
  const response = await fetch(uploadUrl, {
    method: "PUT",
    headers: { "content-type": input.file.type || "application/pdf", "x-upsert": "true" },
    body: input.file,
  });
  if (!response.ok) throw new Error("Could not upload the PDF. Please retry.");
}

async function uploadAssignmentMaterial(input: {
  assignmentId: string;
  fileKind: "question_paper" | "mark_scheme";
  file: File;
}): Promise<void> {
  const prepared = await prepareMaterialUpload(input.assignmentId, input.fileKind);
  if (!prepared.ok) throw new Error(prepared.message);
  await uploadMaterialToSignedUrl({ ...prepared, file: input.file });
}

function PdfUnavailableFallback() {
  return (
    <div className={styles.pdfFallback}>
      <p className={styles.pdfNote}>Original question PDF unavailable. Please retry.</p>
    </div>
  );
}

function DiagramPreview({
  questionId,
  questionLabel,
  lazy = false,
}: {
  questionId: string;
  questionLabel: string;
  lazy?: boolean;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [shouldLoad, setShouldLoad] = useState(!lazy);
  const [state, setState] = useState<
    { status: "idle" } | { status: "loading" } | { status: "ready"; url: string } | { status: "error" }
  >({ status: lazy ? "idle" : "loading" });

  useEffect(() => {
    if (!lazy || shouldLoad || !containerRef.current) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setShouldLoad(true);
          observer.disconnect();
        }
      },
      // Start the next two-ish paper previews while the teacher is reading the
      // current one. This keeps scrolling seamless without signing every PDF.
      { rootMargin: "1400px 0px" },
    );
    observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, [lazy, shouldLoad]);

  useEffect(() => {
    if (!shouldLoad) return;
    let active = true;
    setState({ status: "loading" });
    void (async () => {
      const result = await getBankQuestionPdfUrlAction(questionId);
      if (!active) return;
      if (result.ok) {
        setState({ status: "ready", url: result.url });
        return;
      }
      setState({ status: "error" });
    })();
    return () => {
      active = false;
    };
  }, [questionId, shouldLoad]);

  if (state.status === "idle" || state.status === "loading") {
    return (
      <div ref={containerRef} className={styles.pdfPlaceholder}>
        {state.status === "loading" ? (
          <RotatingProgressText phrases={QUESTION_PDF_PROGRESS_PHRASES} />
        ) : (
          <span>Original question PDF</span>
        )}
      </div>
    );
  }
  if (state.status === "error") return <PdfUnavailableFallback />;
  return (
    <div className={styles.inlinePdfFrame}>
      <iframe
        src={state.url}
        title={`${questionLabel} question PDF`}
        className={styles.pdfIframe}
        loading="eager"
      />
    </div>
  );
}

export function NewAssignmentClient({ subjects }: Props) {
  const router = useRouter();
  const [mode, setMode] = useState<CreationMode>("bank");
  const [activeStep, setActiveStep] = useState<StepId>("subject");
  const [selectedBoard, setSelectedBoard] = useState<string | null>(() => preferredBoard(subjects));
  const [selectedSubjectKey, setSelectedSubjectKey] = useState<string | null>(null);
  const [topics, setTopics] = useState<QuestionBankTopic[]>([]);
  const [selectedTopicId, setSelectedTopicId] = useState<string | null>(null);
  const [browseQuestions, setBrowseQuestions] = useState<TopicQuestion[]>([]);
  const [browseLoading, setBrowseLoading] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [creatingAssignment, setCreatingAssignment] = useState(false);
  const [exporting, setExporting] = useState<"question" | "mark_scheme" | null>(null);
  const [browseSearch, setBrowseSearch] = useState("");
  const [visibleQuestionCount, setVisibleQuestionCount] = useState(20);
  const [unseenOnly, setUnseenOnly] = useState(false);
  const [tray, setTray] = useState<TopicQuestion[]>([]);
  const [previewQuestions, setPreviewQuestions] = useState<QuestionBankDetail[]>([]);
  const [title, setTitle] = useState("");
  const [titleTouched, setTitleTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [ownTitle, setOwnTitle] = useState("");
  const [ownSubject, setOwnSubject] = useState("");
  const [ownQuestionPaper, setOwnQuestionPaper] = useState<File | null>(null);
  const [ownMarkScheme, setOwnMarkScheme] = useState<File | null>(null);
  const [ownUploadPending, setOwnUploadPending] = useState(false);
  const [ownExtractionStarted, setOwnExtractionStarted] = useState(false);
  const topicsRequest = useRef(0);
  const browseRequest = useRef(0);
  const previewRequest = useRef(0);

  const boardOptions = useMemo(
    () => [...new Set(subjects.map((subject) => subject.board))],
    [subjects],
  );
  const boardSubjects = useMemo(
    () => subjects.filter((subject) => subject.board === selectedBoard),
    [selectedBoard, subjects],
  );
  const selectedSubject = useMemo(
    () =>
      subjects.find(
        (subject) => subjectKey(subject.board, subject.subject) === selectedSubjectKey,
      ) ?? null,
    [selectedSubjectKey, subjects],
  );
  const selectedTopic = useMemo(
    () => topics.find((topic) => topic.id === selectedTopicId) ?? null,
    [selectedTopicId, topics],
  );

  const trayIds = useMemo(() => new Set(tray.map((q) => q.id)), [tray]);
  const filteredBrowse = useMemo(() => {
    const search = browseSearch.trim().toLocaleLowerCase();
    return browseQuestions.filter(
      (q) =>
        (!unseenOnly || !q.seen) &&
        (!search || `${q.label} ${q.text}`.toLocaleLowerCase().includes(search)),
    );
  }, [browseQuestions, browseSearch, unseenOnly]);
  const trayMarks = useMemo(
    () => tray.reduce((sum, q) => sum + (q.maxMarks ?? 0), 0),
    [tray],
  );
  const visibleBrowse = filteredBrowse.slice(0, visibleQuestionCount);
  const estMinutes = Math.round(trayMarks * 1.2);

  const unlockedStep = furthestUnlockedStep({
    selectedSubjectKey,
    selectedTopicId,
    previewQuestions,
  });
  const unlockedStepIndex = stepIndex(unlockedStep);
  const previewHasMissingMarkScheme = previewQuestions.some((q) => !q.markSchemeText?.trim());
  const progressPhrase = useRotatingProgressPhrase(progress);
  const modeBusy = pending || ownUploadPending;
  const ownHasBothPdfs = Boolean(ownQuestionPaper && ownMarkScheme);
  const ownCanStart =
    ownTitle.trim().length > 0 && ownSubject.trim().length > 0 && ownHasBothPdfs && !modeBusy;

  useEffect(() => {
    if (!selectedBoard && boardOptions[0]) {
      setSelectedBoard(preferredBoard(subjects) ?? boardOptions[0]);
    }
  }, [boardOptions, selectedBoard, subjects]);

  useEffect(() => {
    if (!titleTouched) setTitle(defaultTitle(selectedTopic));
  }, [selectedTopic, titleTouched]);

  useEffect(() => {
    window.history.replaceState(
      { ...(window.history.state ?? {}), [HISTORY_STEP_KEY]: "subject" },
      "",
      window.location.href,
    );
    const handlePopState = (event: PopStateEvent) => {
      const step = event.state?.[HISTORY_STEP_KEY];
      if (STEPS.some(({ id }) => id === step)) setActiveStep(step as StepId);
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  function navigateToStep(step: StepId): void {
    setActiveStep(step);
    window.history.pushState(
      { ...(window.history.state ?? {}), [HISTORY_STEP_KEY]: step },
      "",
      window.location.href,
    );
  }

  async function loadTopicsForSubject(nextSubjectKey: string): Promise<void> {
    const request = ++topicsRequest.current;
    const { board, subject } = splitSubjectKey(nextSubjectKey);
    setProgress("Loading topics...");
    const result = await listTopicsAction({ board, subject });
    if (request !== topicsRequest.current) return;
    if (!result.ok) {
      setTopics([]);
      setSelectedTopicId(null);
      setBrowseQuestions([]);
      setTray([]);
      setPreviewQuestions([]);
      setProgress(null);
      setError(result.message);
      return;
    }
    setTopics(result.topics);
    setSelectedTopicId(null);
    setBrowseQuestions([]);
    setTray([]);
    setPreviewQuestions([]);
    setProgress(null);
  }

  async function loadBrowseQuestionsForTopic(topicId: string): Promise<void> {
    const request = ++browseRequest.current;
    setBrowseLoading(true);
    try {
      const result = await listTopicQuestionsAction({ topicId });
      if (request !== browseRequest.current) return;
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setBrowseQuestions(result.questions);
    } catch {
      if (request === browseRequest.current) {
        setError("Could not load these questions. Please return to topics and retry.");
      }
    } finally {
      if (request === browseRequest.current) setBrowseLoading(false);
    }
  }

  function handleBack(): void {
    if (mode !== "bank" || activeStep === "subject") {
      router.push("/teacher/assignments");
      return;
    }
    const previousStep = STEPS[stepIndex(activeStep) - 1]?.id ?? "subject";
    setActiveStep(previousStep);
    window.history.replaceState(
      { ...(window.history.state ?? {}), [HISTORY_STEP_KEY]: previousStep },
      "",
      window.location.href,
    );
  }

  function handleModeSelect(nextMode: CreationMode): void {
    if (modeBusy || nextMode === mode) return;
    setMode(nextMode);
    setError(null);
    setProgress(null);
  }

  function handleOwnFileChange(
    fileKind: "question_paper" | "mark_scheme",
    fileList: FileList | null,
  ): void {
    const file = fileList?.[0] ?? null;
    setOwnExtractionStarted(false);
    if (file && file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
      setError("Upload PDF files only.");
      if (fileKind === "question_paper") setOwnQuestionPaper(null);
      else setOwnMarkScheme(null);
      return;
    }
    setError(null);
    if (fileKind === "question_paper") setOwnQuestionPaper(file);
    else setOwnMarkScheme(file);
  }

  function handleStartOwnExtraction(): void {
    if (!ownHasBothPdfs || !ownQuestionPaper || !ownMarkScheme) {
      setError("Upload both the question paper and the mark scheme before starting extraction.");
      return;
    }
    if (!ownTitle.trim() || !ownSubject.trim()) {
      setError("Enter a title and subject.");
      return;
    }
    setError(null);
    setOwnUploadPending(true);
    setOwnExtractionStarted(false);
    void (async () => {
      try {
        setProgress("Creating assignment...");
        const created = await createAssignment({ title: ownTitle, subject: ownSubject });
        if (!created.ok) throw new Error(created.message);
        setProgress("Uploading materials...");
        await Promise.all([
          uploadAssignmentMaterial({
            assignmentId: created.assignmentId,
            fileKind: "question_paper",
            file: ownQuestionPaper,
          }),
          uploadAssignmentMaterial({
            assignmentId: created.assignmentId,
            fileKind: "mark_scheme",
            file: ownMarkScheme,
          }),
        ]);
        setProgress("Starting extraction...");
        const ready = await markAssignmentReadyForReview(created.assignmentId);
        if (!ready.ok) throw new Error(ready.message);
        setOwnExtractionStarted(true);
        setProgress("Extraction running. Opening review...");
        router.push(`/teacher/assignments/${created.assignmentId}/review`);
      } catch (error) {
        setProgress(null);
        setError(
          error instanceof Error ? error.message : "Could not start extraction. Please retry.",
        );
      } finally {
        setOwnUploadPending(false);
      }
    })();
  }

  function resetDownstreamFromSubject(): void {
    topicsRequest.current += 1;
    browseRequest.current += 1;
    previewRequest.current += 1;
    setTopics([]);
    setSelectedTopicId(null);
    setBrowseQuestions([]);
    setTray([]);
    setPreviewQuestions([]);
    setActiveStep("subject");
    if (!titleTouched) setTitle("");
  }

  function resetDownstreamFromTopic(): void {
    browseRequest.current += 1;
    previewRequest.current += 1;
    setBrowseQuestions([]);
    setTray([]);
    setPreviewQuestions([]);
  }

  function handleBoardSelect(board: string): void {
    if (board === selectedBoard) return;
    setSelectedBoard(board);
    setSelectedSubjectKey(null);
    setError(null);
    setProgress(null);
    resetDownstreamFromSubject();
  }

  function handleSubjectSelect(nextSubjectKey: string): void {
    if (nextSubjectKey === selectedSubjectKey) {
      navigateToStep("topic");
      return;
    }
    setSelectedSubjectKey(nextSubjectKey);
    setError(null);
    resetDownstreamFromSubject();
    navigateToStep("topic");
    void loadTopicsForSubject(nextSubjectKey);
  }

  function handleTopicSelect(topicId: string): void {
    setSelectedTopicId(topicId);
    setError(null);
    setBrowseSearch("");
    setVisibleQuestionCount(20);
    resetDownstreamFromTopic();
    navigateToStep("generate");
    void loadBrowseQuestionsForTopic(topicId);
  }

  function handleTrayAdd(question: TopicQuestion): void {
    if (trayIds.has(question.id)) return;
    setTray((current) => [...current, question]);
    previewRequest.current += 1;
    setPreviewLoading(false);
    setPreviewQuestions([]);
  }

  function handleTrayRemove(index: number): void {
    setTray((current) => current.filter((_, i) => i !== index));
    previewRequest.current += 1;
    setPreviewLoading(false);
    setPreviewQuestions([]);
  }

  function handleTrayMove(index: number, direction: -1 | 1): void {
    const next = index + direction;
    setTray((current) => {
      if (next < 0 || next >= current.length) return current;
      const arr = [...current];
      const tmp = arr[index] as TopicQuestion;
      arr[index] = arr[next] as TopicQuestion;
      arr[next] = tmp;
      return arr;
    });
    previewRequest.current += 1;
    setPreviewLoading(false);
    setPreviewQuestions([]);
  }

  function handlePreview(): void {
    if (tray.length === 0) {
      setError("Add at least one question to the set.");
      return;
    }
    setError(null);
    const request = ++previewRequest.current;
    const questionIds = tray.map((q) => q.id);
    setPreviewLoading(true);
    void (async () => {
      try {
        setProgress("Loading full preview...");
        const result = await loadBankQuestionDetails({ questionIds });
        if (request !== previewRequest.current) return;
        setProgress(null);
        if (!result.ok) {
          setError(result.message);
          return;
        }
        setPreviewQuestions(result.questions);
        navigateToStep("preview");
      } catch {
        if (request === previewRequest.current) {
          setProgress(null);
          setError("Could not load the preview. Please retry.");
        }
      } finally {
        if (request === previewRequest.current) setPreviewLoading(false);
      }
    })();
  }

  function handleCreateAssignment(): void {
    if (creatingAssignment) return;
    if (tray.length === 0 || !selectedTopicId) {
      setError("Add at least one question to the set.");
      return;
    }
    setError(null);
    setCreatingAssignment(true);
    void (async () => {
      try {
        setProgress("Creating assignment...");
        const result = await createAssignmentFromBank({
          title,
          subject: selectedSubject?.subject ?? "",
          topicId: selectedTopicId,
          questionIds: tray.map((q) => q.id),
        });
        setProgress(null);
        if (!result.ok) {
          setError(result.message);
          return;
        }
        router.push(`/teacher/assignments/${result.assignmentId}/deliver`);
      } catch {
        setProgress(null);
        setError("Could not create the assignment. Please retry.");
      } finally {
        setCreatingAssignment(false);
      }
    })();
  }

  async function handleExport(kind: "question" | "mark_scheme"): Promise<void> {
    if (tray.length === 0 || exporting) return;
    setError(null);
    setExporting(kind);
    try {
      const response = await fetch("/api/v1/teacher/question-bank/export", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          kind,
          question_ids: tray.map((question) => question.id),
          title,
          subject: selectedSubject?.subject ?? "",
        }),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null) as { error?: string } | null;
        throw new Error(body?.error ?? "Could not export this paper.");
      }
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = kind === "question" ? "question-paper.pdf" : "mark-scheme.pdf";
      link.click();
      URL.revokeObjectURL(url);
    } catch (exportError) {
      setError(exportError instanceof Error ? exportError.message : "Could not export this paper.");
    } finally {
      setExporting(null);
    }
  }

  function handleStepClick(stepId: StepId): void {
    if (pending) return;
    if (stepIndex(stepId) > unlockedStepIndex) return;
    navigateToStep(stepId);
  }

  return (
    <div className={styles.shell}>
      <button
        type="button"
        className={`${styles.backButton} teacher-page-backlink`}
        onClick={handleBack}
      >
        <span aria-hidden="true">←</span>
        {mode === "bank" && activeStep === "generate"
          ? "Back to topics"
          : mode === "bank" && activeStep === "preview"
            ? "Back to set"
            : mode === "bank" && activeStep === "topic"
              ? "Back to subjects"
              : "Back to assignments"}
      </button>

      <section className={styles.modeGrid} aria-label="Assignment creation mode">
        <button
          type="button"
          className={`${styles.modeCard} ${mode === "bank" ? styles.modeCardActive : ""}`}
          aria-pressed={mode === "bank"}
          disabled={modeBusy}
          onClick={() => handleModeSelect("bank")}
        >
          <span className={`serif ${styles.modeTitle}`}>From the question bank</span>
          <span className={styles.modeSubtitle}>
            Pick vetted questions by board, subject, and topic, then preview the set before delivery.
          </span>
        </button>
        <button
          type="button"
          className={`${styles.modeCard} ${mode === "own" ? styles.modeCardActive : ""}`}
          aria-pressed={mode === "own"}
          disabled={modeBusy}
          onClick={() => handleModeSelect("own")}
        >
          <span className={`serif ${styles.modeTitle}`}>Upload your own paper</span>
          <span className={styles.modeSubtitle}>
            Use any paper you have the right to share with your students — the AI reads it and
            builds the mark scheme review for you.
          </span>
        </button>
      </section>

      {mode === "bank" ? (
        <ol className={`asgn-steps ${styles.steps}`} aria-label="Question bank assignment progress">
          {STEPS.map((step, index) => {
            const isCurrent = activeStep === step.id;
            const isUnlocked = index <= unlockedStepIndex;
            const stateClass = isCurrent
              ? "asgn-step-current"
              : isUnlocked
                ? "asgn-step-done"
                : "asgn-step-todo";
            return (
              <li key={step.id}>
                <button
                  type="button"
                  className={`asgn-step ${stateClass} ${styles.stepButton}`}
                  aria-current={isCurrent ? "step" : undefined}
                  disabled={!isUnlocked || pending}
                  onClick={() => handleStepClick(step.id)}
                >
                  <span className="asgn-step-num">{index + 1}</span>
                  <span className="asgn-step-label">{step.label}</span>
                </button>
              </li>
            );
          })}
        </ol>
      ) : null}

      {mode === "own" ? (
        <section className={`section-card ${styles.stepCard}`}>
          <div className={styles.stepHeader}>
            <div>
              <div className="teacher-page-kicker">Own paper</div>
              <h2 className={`serif ${styles.stepTitle}`}>Upload question paper and mark scheme</h2>
              <p className={styles.stepLede}>
                Name the assignment, add the subject, then upload both PDFs. Bujhchi will open the
                existing review screen once extraction starts.
              </p>
            </div>
          </div>

          <div className={styles.uploadFormGrid}>
            <label className={styles.uploadField}>
              <span className={styles.titleLabel}>Assignment name</span>
              <input
                className={styles.uploadInput}
                value={ownTitle}
                maxLength={160}
                disabled={ownUploadPending}
                placeholder="Latest paper practice"
                onChange={(event) => {
                  setOwnExtractionStarted(false);
                  setOwnTitle(event.target.value);
                }}
              />
            </label>
            <label className={styles.uploadField}>
              <span className={styles.titleLabel}>Subject</span>
              <input
                className={styles.uploadInput}
                value={ownSubject}
                maxLength={120}
                disabled={ownUploadPending}
                placeholder="Mathematics"
                onChange={(event) => {
                  setOwnExtractionStarted(false);
                  setOwnSubject(event.target.value);
                }}
              />
            </label>
          </div>

          <div className={styles.uploadGrid}>
            <label
              className={`${styles.fileDrop} ${
                ownQuestionPaper ? styles.fileDropSelected : ""
              }`}
            >
              <span className={styles.fileKind}>Question paper PDF</span>
              <span className={styles.fileName}>
                {ownQuestionPaper ? ownQuestionPaper.name : "Choose question paper"}
              </span>
              <span className={styles.fileMeta}>
                {ownQuestionPaper ? formatFileSize(ownQuestionPaper.size) : "PDF only"}
              </span>
              <input
                className={styles.fileInput}
                type="file"
                accept="application/pdf,.pdf"
                disabled={ownUploadPending}
                onChange={(event) => handleOwnFileChange("question_paper", event.target.files)}
              />
            </label>
            <label
              className={`${styles.fileDrop} ${ownMarkScheme ? styles.fileDropSelected : ""}`}
            >
              <span className={styles.fileKind}>Mark scheme PDF</span>
              <span className={styles.fileName}>
                {ownMarkScheme ? ownMarkScheme.name : "Choose mark scheme"}
              </span>
              <span className={styles.fileMeta}>
                {ownMarkScheme ? formatFileSize(ownMarkScheme.size) : "PDF only"}
              </span>
              <input
                className={styles.fileInput}
                type="file"
                accept="application/pdf,.pdf"
                disabled={ownUploadPending}
                onChange={(event) => handleOwnFileChange("mark_scheme", event.target.files)}
              />
            </label>
          </div>

          <p className={styles.uploadDisclaimer}>
            You're responsible for materials you upload. Bujhchi stores them privately for your
            batches only.
          </p>

          {ownExtractionStarted ? (
            <div className={styles.uploadHandoff}>
              Extraction is running. Opening the review page now.
            </div>
          ) : null}

          <div className={styles.uploadActions}>
            <button
              type="button"
              className="btn btn-primary"
              disabled={!ownCanStart}
              onClick={handleStartOwnExtraction}
            >
              {ownUploadPending ? "Uploading..." : "Start extraction"}
            </button>
            {!ownHasBothPdfs ? (
              <span className={styles.uploadHint}>
                Upload both the question paper and the mark scheme before starting extraction.
              </span>
            ) : !ownTitle.trim() || !ownSubject.trim() ? (
              <span className={styles.uploadHint}>Enter a title and subject first.</span>
            ) : null}
          </div>
        </section>
      ) : null}

      {mode === "bank" && activeStep === "subject" ? (
        <section className={`section-card ${styles.stepCard}`}>
          <div className={styles.stepHeader}>
            <div>
              <div className="teacher-page-kicker">Step 1</div>
              <h2 className={`serif ${styles.stepTitle}`}>Choose board and subject</h2>
              <p className={styles.stepLede}>
                Start with the exam board, then pick the subject you want to build from.
              </p>
            </div>
          </div>

          {boardOptions.length > 0 ? (
            <div className={styles.boardToggle} role="tablist" aria-label="Exam board">
              {boardOptions.map((board) => (
                <button
                  key={board}
                  type="button"
                  role="tab"
                  aria-selected={board === selectedBoard}
                  className={`${styles.boardButton} ${
                    board === selectedBoard ? styles.boardButtonActive : ""
                  }`}
                  onClick={() => handleBoardSelect(board)}
                  disabled={pending}
                >
                  {board}
                </button>
              ))}
            </div>
          ) : null}

          {boardSubjects.length === 0 ? (
            <div className="teacher-empty">
              <div className="serif teacher-empty-title">No subjects are ready yet.</div>
              <div className="teacher-empty-copy">
                Once the question bank is populated, your subjects appear here with their live
                question counts.
              </div>
            </div>
          ) : (
            <div className={styles.subjectGrid}>
              {boardSubjects.map((subject) => {
                const key = subjectKey(subject.board, subject.subject);
                const isSelected = key === selectedSubjectKey;
                return (
                  <button
                    key={key}
                    type="button"
                    className={`${styles.subjectCard} ${
                      isSelected ? styles.subjectCardSelected : ""
                    }`}
                    onClick={() => handleSubjectSelect(key)}
                    disabled={pending}
                  >
                    <span className={`serif ${styles.subjectName}`}>
                      {subjectDisplayName(subject.board, subject.subject)}
                    </span>
                    <span className={styles.subjectCount}>
                      {subject.question_count.toLocaleString()} questions
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      ) : null}

      {mode === "bank" && activeStep === "topic" ? (
        <section className={`section-card ${styles.stepCard}`}>
          <div className={styles.stepHeader}>
            <div>
              <div className="teacher-page-kicker">Step 2</div>
              <h2 className={`serif ${styles.stepTitle}`}>Choose a topic</h2>
              <p className={styles.stepLede}>
                {selectedSubject
                  ? `${selectedSubject.subject} · ${selectedSubject.board}`
                  : "Pick the topic you want to turn into a practice set."}
              </p>
            </div>
          </div>

          {pending && topics.length === 0 ? (
            <div className="teacher-empty">
              <div className="serif teacher-empty-title">Loading topics…</div>
              <div className="teacher-empty-copy">
                The topic list stays inside this panel so the page never grows while you browse.
              </div>
            </div>
          ) : topics.length === 0 ? (
            <div className="teacher-empty">
              <div className="serif teacher-empty-title">No active topics yet.</div>
              <div className="teacher-empty-copy">
                This subject is in the bank, but no topic is currently ready to generate from.
              </div>
            </div>
          ) : (
            <div className={styles.topicScroller}>
              <div className={styles.topicList}>
                {topics.map((topic) => {
                  const isSelected = topic.id === selectedTopicId;
                  return (
                    <button
                      key={topic.id}
                      type="button"
                      className={`${styles.topicRow} ${isSelected ? styles.topicRowSelected : ""}`}
                      onClick={() => handleTopicSelect(topic.id)}
                      disabled={pending}
                    >
                      <span className={styles.topicNumber}>{topic.topic_number}</span>
                      <span className={`serif ${styles.topicName}`}>{topic.topic_name}</span>
                      <span className={styles.topicCount}>
                        {topic.question_count.toLocaleString()}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      ) : null}

      {mode === "bank" && activeStep === "generate" ? (
        <section className={`section-card ${styles.stepCard}`}>
          <div className={styles.stepHeader}>
            <div>
              <div className="teacher-page-kicker">Step 3</div>
              <h2 className={`serif ${styles.stepTitle}`}>Browse and build your set</h2>
              <p className={styles.stepLede}>
                {selectedTopic
                  ? `${selectedTopic.topic_name} · ${selectedTopic.question_count.toLocaleString()} available`
                  : "Browse questions and add them to your set in any order."}
              </p>
            </div>
          </div>

          <div className={styles.browseShell}>
            <div className={styles.browsePanel}>
              <div className={styles.browseFilter}>
                <input
                  type="search"
                  className={styles.browseSearch}
                  value={browseSearch}
                  onChange={(event) => {
                    setBrowseSearch(event.target.value);
                    setVisibleQuestionCount(20);
                  }}
                  placeholder="Search these questions"
                  aria-label="Search questions"
                />
                <button
                  type="button"
                  className={`${styles.filterToggle} ${unseenOnly ? styles.filterToggleActive : ""}`}
                  onClick={() => {
                    setUnseenOnly((v) => !v);
                    setVisibleQuestionCount(20);
                  }}
                >
                  Unseen only
                </button>
                <span className={styles.browseCount}>
                  {filteredBrowse.length} question{filteredBrowse.length !== 1 ? "s" : ""}
                </span>
              </div>

              {browseLoading ? (
                <div className="teacher-empty">
                  <div className="serif teacher-empty-title">Loading questions…</div>
                </div>
              ) : filteredBrowse.length === 0 ? (
                <div className="teacher-empty">
                  <div className="serif teacher-empty-title">
                    {unseenOnly ? "No unseen questions remain." : "No questions available."}
                  </div>
                </div>
              ) : (
                <div className={styles.browseList}>
                  {visibleBrowse.map((question) => {
                    const inTray = trayIds.has(question.id);
                    return (
                      <article
                        key={question.id}
                        className={`${styles.browseQuestion} ${inTray ? styles.browseQuestionAdded : ""}`}
                      >
                        <div className={styles.browseQuestionTopRow}>
                          <span className={styles.questionLabel}>
                            {formatQuestionSourceLabel(question)}
                          </span>
                          <div className={styles.browseQuestionMeta}>
                            {!question.seen ? (
                              <span className={styles.unseenBadge}>Unseen</span>
                            ) : null}
                            {question.maxMarks !== null ? (
                              <span className={styles.marksChip}>
                                {marksLabel(question.maxMarks)}
                              </span>
                            ) : null}
                          </div>
                        </div>
                        <div className={styles.questionTextExpanded}>
                          <div className={styles.diagramRow}>
                            <span className={styles.diagramBadge}>Original question PDF</span>
                          </div>
                          <DiagramPreview
                            questionId={question.id}
                            questionLabel={formatQuestionSourceLabel(question)}
                            lazy
                          />
                        </div>
                        <div className={styles.browseQuestionActions}>
                          <button
                            type="button"
                            className={inTray ? styles.addedButton : styles.addButton}
                            disabled={inTray}
                            onClick={() => handleTrayAdd(question)}
                          >
                            {inTray ? "Added" : "+ Add to set"}
                          </button>
                        </div>
                      </article>
                    );
                  })}
                  {visibleBrowse.length < filteredBrowse.length ? (
                    <button
                      type="button"
                      className="btn btn-ghost"
                      onClick={() => setVisibleQuestionCount((count) => count + 20)}
                    >
                      Show 20 more
                    </button>
                  ) : null}
                </div>
              )}
            </div>

            <div className={styles.trayPanel}>
              <div className={styles.trayHeader}>
                <span className="teacher-page-kicker">Your set</span>
                <span className={styles.trayCount}>
                  {tray.length} question{tray.length !== 1 ? "s" : ""}
                </span>
              </div>

              {tray.length === 0 ? (
                <p className={styles.trayEmpty}>
                  Add questions from the browser to build your set.
                </p>
              ) : (
                <div className={styles.trayList}>
                  {tray.map((question, index) => (
                    <div key={question.id} className={styles.trayItem}>
                      <div className={styles.trayItemMeta}>
                        <span className={styles.trayItemLabel}>
                          {formatQuestionSourceLabel(question)}
                        </span>
                        {question.maxMarks !== null ? (
                          <span className={styles.marksChip}>
                            {marksLabel(question.maxMarks)}
                          </span>
                        ) : null}
                      </div>
                      <div className={styles.trayItemActions}>
                        <button
                          type="button"
                          className={styles.trayMove}
                          aria-label="Move up"
                          disabled={index === 0}
                          onClick={() => handleTrayMove(index, -1)}
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          className={styles.trayMove}
                          aria-label="Move down"
                          disabled={index === tray.length - 1}
                          onClick={() => handleTrayMove(index, 1)}
                        >
                          ↓
                        </button>
                        <button
                          type="button"
                          className={styles.trayRemove}
                          aria-label="Remove"
                          onClick={() => handleTrayRemove(index)}
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {tray.length > 0 ? (
                <div className={styles.trayTotals}>
                  <span>{tray.length} q</span>
                  <span>·</span>
                  <span>{trayMarks} marks</span>
                  <span>·</span>
                  <span>~{estMinutes} min</span>
                </div>
              ) : null}

              <div className={styles.stickyFooter}>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={pending || previewLoading || tray.length === 0}
                  onClick={handlePreview}
                >
                  {previewLoading ? "Loading preview..." : "Preview & confirm →"}
                </button>
              </div>
            </div>
          </div>
        </section>
      ) : null}

      {mode === "bank" && activeStep === "preview" ? (
        <section className={`section-card ${styles.previewStage}`}>
          <div className={styles.stepHeader}>
            <div>
              <div className="teacher-page-kicker">Step 4</div>
              <h2 className={`serif ${styles.stepTitle}`}>Preview the paper sheet</h2>
              <p className={styles.stepLede}>
                Freeze the title, review the mark schemes, then create the assignment and go
                straight to delivery.
              </p>
            </div>
          </div>

          <label className={styles.titleField}>
            <span className={styles.titleLabel}>Assignment title</span>
            <input
              className={styles.titleInput}
              value={title}
              maxLength={160}
              onChange={(event) => {
                setTitleTouched(true);
                setTitle(event.target.value);
              }}
            />
          </label>

          {previewHasMissingMarkScheme ? (
            <div className={styles.previewError}>
              One or more selected questions are missing mark-scheme text, so this preview cannot
              become an assignment yet.
            </div>
          ) : null}

          <div className={styles.previewStack}>
            {previewQuestions.map((question, index) => (
              <article key={question.id} className={styles.previewSheet}>
                <div className={styles.previewHeader}>
                  <div>
                    <div className={styles.previewKicker}>Question {index + 1}</div>
                    <h3 className={styles.previewLabel}>
                      {formatQuestionSourceLabel(question)}
                    </h3>
                  </div>
                  {question.maxMarks !== null ? (
                    <span className={styles.marksChip}>{marksLabel(question.maxMarks)}</span>
                  ) : null}
                </div>

                <div className={styles.previewPaper}>
                  <DiagramPreview
                    questionId={question.id}
                    questionLabel={formatQuestionSourceLabel(question)}
                  />
                </div>

                <section className={styles.markSchemeWell}>
                  <div className={styles.markSchemeKicker}>Mark scheme</div>
                  <div className={styles.markSchemeText}>
                    <p>{question.markSchemeText ? "Matched and ready for grading." : "Mark scheme unavailable."}</p>
                  </div>
                </section>
              </article>
            ))}
          </div>

          <div className={styles.previewFooter}>
            <button
              type="button"
              className="btn btn-ghost"
              disabled={pending}
              onClick={() => window.history.back()}
            >
              Back to set
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              disabled={Boolean(exporting) || tray.length === 0}
              onClick={() => void handleExport("question")}
            >
              {exporting === "question" ? "Building QP..." : "Download question paper"}
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              disabled={Boolean(exporting) || tray.length === 0}
              onClick={() => void handleExport("mark_scheme")}
            >
              {exporting === "mark_scheme" ? "Building MS..." : "Download mark scheme"}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={pending || creatingAssignment || previewHasMissingMarkScheme || tray.length === 0}
              onClick={handleCreateAssignment}
            >
              {creatingAssignment ? "Creating..." : "Create assignment"}
            </button>
          </div>
        </section>
      ) : null}

      <div className={styles.feedback} role="status" aria-live="polite">
        {error ? <p className="form-error">{error}</p> : null}
        {progress ? (
          <p className="form-success">
            <span>{progress}</span>
            <span className={styles.progressPhrase}>{progressPhrase}</span>
          </p>
        ) : null}
      </div>
    </div>
  );
}
