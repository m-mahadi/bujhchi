import { useCallback, useEffect, useState } from "react";
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import * as DocumentPicker from "expo-document-picker";

import { Body, Button, Card, Chip, GroupHeader, Muted, NavBar, Screen, Serif } from "../components/ui";
import { ProgressPhrase } from "../components/ProgressPhrase";
import { useNav, type ScreenProps } from "../navigation/Navigator";
import { createSelfPracticeSession, deleteSelfPracticeSession, listSelfPracticeSessions, startSelfPracticeSetup } from "../lib/self-practice/sessions";
import { uploadSelfPracticeMaterial } from "../lib/self-practice/material-upload";
import { colors, radius, spacing } from "../theme/tokens";

interface PickedFile {
  uri: string;
  name: string;
}

type SessionType = "trial" | "paid";
type EntitlementState =
  | { phase: "loading" }
  | { phase: "error"; message: string }
  | { phase: "ready"; enabled: boolean; trialAvailable: boolean; papersRemaining: number };

const PAPER_SETUP_PHRASES = [
  "Creating your paper space...",
  "Uploading the question paper...",
  "Uploading the mark scheme...",
  "Starting extraction...",
];

export function PaperSetupScreen(_props: ScreenProps) {
  const nav = useNav();
  const [qp, setQp] = useState<PickedFile | null>(null);
  const [ms, setMs] = useState<PickedFile | null>(null);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState<string | null>(null);
  const [subject, setSubject] = useState("");
  const [board, setBoard] = useState("");
  const [paperType, setPaperType] = useState("");
  const [sessionType, setSessionType] = useState<SessionType | null>(null);
  const [entitlement, setEntitlement] = useState<EntitlementState>({ phase: "loading" });

  const loadEntitlement = useCallback(async () => {
    setSessionType(null);
    setEntitlement({ phase: "loading" });
    const result = await listSelfPracticeSessions();
    if (!result.ok) {
      setEntitlement({ phase: "error", message: result.message });
      return;
    }
    const next = {
      phase: "ready" as const,
      enabled: result.data.self_practice_enabled,
      trialAvailable: result.data.trial_available,
      papersRemaining: result.data.papers_remaining,
    };
    setEntitlement(next);
    setSessionType(next.enabled
      ? next.trialAvailable ? "trial" : next.papersRemaining > 0 ? "paid" : null
      : null);
  }, []);

  useEffect(() => {
    void loadEntitlement();
  }, [loadEntitlement]);

  const ready =
    sessionType != null && qp != null && ms != null && subject.trim() !== "" && board.trim() !== "" && paperType.trim() !== "";

  const pick = async (set: (f: PickedFile | null) => void) => {
    if (busy) return;
    const result = await DocumentPicker.getDocumentAsync({
      type: "application/pdf",
      copyToCacheDirectory: true,
      multiple: false,
    });
    if (result.canceled) return;
    const asset = result.assets?.[0];
    if (asset) {
      set({ uri: asset.uri, name: asset.name ?? "paper.pdf" });
    }
  };

  const setup = async () => {
    if (!ready || !sessionType) return;
    const subj = subject.trim();
    const brd = board.trim();
    const ppr = paperType.trim();
    setBusy(true);

    setStep("Creating session…");
    const created = await createSelfPracticeSession({ session_type: sessionType, subject: subj, board: brd, paper_type: ppr });
    if (!created.ok) {
      setBusy(false);
      setStep(null);
      Alert.alert("Couldn't start setup", created.message);
      return;
    }
    const sessionId = created.data.session_id;

    // A session abandoned mid-setup would otherwise sit in "Your papers" as a
    // zombie "Setting up…" row, so archive it before bailing out.
    const bail = (title: string, message: string) => {
      void deleteSelfPracticeSession(sessionId);
      setBusy(false);
      setStep(null);
      Alert.alert(title, message);
    };

    setStep("Uploading question paper…");
    const qpUp = await uploadSelfPracticeMaterial(sessionId, "question_paper", qp.uri);
    if (!qpUp.ok) {
      bail("Upload failed", qpUp.message);
      return;
    }

    setStep("Uploading mark scheme…");
    const msUp = await uploadSelfPracticeMaterial(sessionId, "mark_scheme", ms.uri);
    if (!msUp.ok) {
      bail("Upload failed", msUp.message);
      return;
    }

    setStep("Starting marking…");
    const start = await startSelfPracticeSetup(sessionId);
    if (!start.ok) {
      bail("Couldn't start setup", start.message);
      return;
    }
    setBusy(false);
    setStep(null);
    nav.replace("SelfPracticeSession", { sessionId, preview: false, label: `${subj} · ${ppr}` });
  };

  return (
    <Screen keyboardAvoiding>
      <NavBar onBack={() => nav.goBack()} backLabel="Practice" />
      <View style={styles.body}>
        <Serif style={styles.title}>Set up a paper</Serif>
        <Muted>Upload the question paper and the matching mark scheme (PDF).</Muted>

        {entitlement.phase === "loading" ? (
          <Muted>Checking your free trial and paper unlocks…</Muted>
        ) : entitlement.phase === "error" ? (
          <Card>
            <Body>Couldn&rsquo;t check your paper unlocks.</Body>
            <Muted>{entitlement.message}</Muted>
            <Button title="Try again" kind="soft" size="sm" onPress={() => void loadEntitlement()} />
          </Card>
        ) : !entitlement.enabled ? (
          <Card>
            <Chip tone="accent">Coming soon</Chip>
            <Body>Self-practice is not open yet.</Body>
          </Card>
        ) : (
          <View>
            <GroupHeader>Choose how to use this paper</GroupHeader>
            <View style={styles.fundingOptions}>
              <FundingOption
                title="Free trial"
                detail="Marks the first 2 questions · uses no paper unlock"
                available={entitlement.trialAvailable}
                selected={sessionType === "trial"}
                onPress={() => setSessionType("trial")}
              />
              <FundingOption
                title="Full paper"
                detail={`Marks every question · uses 1 unlock · ${entitlement.papersRemaining} left`}
                available={entitlement.papersRemaining > 0}
                selected={sessionType === "paid"}
                onPress={() => setSessionType("paid")}
              />
            </View>
            {!entitlement.trialAvailable && entitlement.papersRemaining === 0 ? (
              <Button title="Get paper unlocks" kind="soft" full onPress={() => nav.navigate("Paywall")} />
            ) : null}
          </View>
        )}

        <Card>
          <View style={styles.uploadRow}>
            <Body style={styles.uploadLabel}>Question paper</Body>
            <Chip tone={qp ? "sage" : "ink"}>{qp ? "Selected" : "Needed"}</Chip>
          </View>
          {qp ? <Muted>{qp.name}</Muted> : null}
          <Button title={qp ? "Choose a different PDF" : "Choose PDF"} kind="soft" size="sm" disabled={busy} onPress={() => void pick(setQp)} />
        </Card>

        <Card>
          <View style={styles.uploadRow}>
            <Body style={styles.uploadLabel}>Mark scheme</Body>
            <Chip tone={ms ? "sage" : "ink"}>{ms ? "Selected" : "Needed"}</Chip>
          </View>
          {ms ? <Muted>{ms.name}</Muted> : null}
          <Button title={ms ? "Choose a different PDF" : "Choose PDF"} kind="soft" size="sm" disabled={busy} onPress={() => void pick(setMs)} />
        </Card>

        <View>
          <GroupHeader>Tag this paper</GroupHeader>
          <View style={styles.fields}>
            <View style={styles.field}>
              <Text style={styles.fieldLabel}>Subject</Text>
              <TextInput
                style={styles.input}
                value={subject}
                onChangeText={setSubject}
                editable={!busy}
                placeholder="e.g. Further Pure Math 4PM1"
                placeholderTextColor={colors.ink4}
                returnKeyType="next"
              />
            </View>
            <View style={styles.field}>
              <Text style={styles.fieldLabel}>Board</Text>
              <TextInput
                style={styles.input}
                value={board}
                onChangeText={setBoard}
                editable={!busy}
                placeholder="e.g. Edexcel"
                placeholderTextColor={colors.ink4}
                returnKeyType="next"
              />
            </View>
            <View style={styles.field}>
              <Text style={styles.fieldLabel}>Paper</Text>
              <TextInput
                style={styles.input}
                value={paperType}
                onChangeText={setPaperType}
                editable={!busy}
                placeholder="e.g. P1 · Oct/Nov 2023"
                placeholderTextColor={colors.ink4}
                returnKeyType="done"
              />
            </View>
          </View>
        </View>

        {sessionType ? <View style={styles.note}>
          <View style={styles.dot} />
          <View style={styles.noteText}>
            <Body style={styles.noteTitle}>
              {sessionType === "trial" ? "Free trial · first 2 questions" : "Full paper · 1 unlock after setup succeeds"}
            </Body>
            <Muted>{sessionType === "trial" ? "Your paid paper unlocks stay untouched." : "Every extracted question will be available."}</Muted>
          </View>
        </View> : null}

        <Button
          title={busy ? (step ?? "Setting up…") : sessionType === "trial" ? "Start free trial" : sessionType === "paid" ? "Set up · use 1 unlock" : "Choose trial or full paper"}
          full
          loading={busy}
          disabled={!ready || busy}
          onPress={() => void setup()}
        />
        {busy ? (
          <View style={styles.progressBlock}>
            <ProgressPhrase phrases={PAPER_SETUP_PHRASES} style={styles.stepText} />
            {step ? <Muted style={styles.stepSubText}>{step}</Muted> : null}
          </View>
        ) : null}
      </View>
    </Screen>
  );
}

function FundingOption({
  title,
  detail,
  available,
  selected,
  onPress,
}: {
  title: string;
  detail: string;
  available: boolean;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: selected, disabled: !available }}
      disabled={!available}
      onPress={onPress}
      style={[styles.fundingOption, selected && styles.fundingOptionSelected, !available && styles.fundingOptionDisabled]}
    >
      <View style={styles.fundingText}>
        <Body style={styles.uploadLabel}>{title}</Body>
        <Muted>{detail}</Muted>
      </View>
      <Chip tone={selected ? "accent" : "ink"}>{available ? selected ? "Selected" : "Choose" : "Unavailable"}</Chip>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: spacing.lg, gap: spacing.lg },
  title: { fontSize: 22, fontWeight: "600" },
  uploadRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  uploadLabel: { color: colors.ink, fontWeight: "600", fontSize: 13 },
  fundingOptions: { gap: spacing.sm },
  fundingOption: { flexDirection: "row", alignItems: "center", gap: spacing.md, backgroundColor: colors.surface, borderColor: colors.hairline, borderWidth: 1, borderRadius: radius.row, padding: spacing.md },
  fundingOptionSelected: { borderColor: colors.accent },
  fundingOptionDisabled: { opacity: 0.55 },
  fundingText: { flex: 1, gap: spacing.xs },
  fields: { gap: spacing.md },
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
  note: { flexDirection: "row", gap: spacing.md, backgroundColor: colors.surface, borderColor: colors.hairline, borderWidth: 1, borderRadius: radius.card, padding: spacing.lg },
  dot: { width: 8, height: 8, borderRadius: radius.sm, backgroundColor: colors.accent, marginTop: 5 },
  noteText: { flex: 1, gap: spacing.xs },
  noteTitle: { color: colors.ink, fontWeight: "600", fontSize: 13 },
  stepText: { textAlign: "center" },
  stepSubText: { textAlign: "center", fontSize: 12 },
  progressBlock: { gap: spacing.xs },
});
