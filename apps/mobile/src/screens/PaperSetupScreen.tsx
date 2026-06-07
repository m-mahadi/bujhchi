import { useState } from "react";
import { Alert, StyleSheet, Text, TextInput, View } from "react-native";
import * as DocumentPicker from "expo-document-picker";

import { Body, Button, Card, Chip, GroupHeader, Muted, NavBar, Screen, Serif } from "../components/ui";
import { useNav, type ScreenProps } from "../navigation/Navigator";
import { createSelfPracticeSession, startSelfPracticeSetup } from "../lib/self-practice/sessions";
import { uploadSelfPracticeMaterial } from "../lib/self-practice/material-upload";
import { colors, radius, spacing } from "../theme/tokens";

interface PickedFile {
  uri: string;
  name: string;
}

export function PaperSetupScreen(_props: ScreenProps) {
  const nav = useNav();
  const [qp, setQp] = useState<PickedFile | null>(null);
  const [ms, setMs] = useState<PickedFile | null>(null);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState<string | null>(null);
  const [subject, setSubject] = useState("");
  const [board, setBoard] = useState("");
  const [paperType, setPaperType] = useState("");

  const ready =
    qp != null && ms != null && subject.trim() !== "" && board.trim() !== "" && paperType.trim() !== "";

  const pick = async (set: (f: PickedFile | null) => void) => {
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
    if (!ready) return;
    const subj = subject.trim();
    const brd = board.trim();
    const ppr = paperType.trim();
    setBusy(true);

    setStep("Creating session…");
    // Prefer a paid session (full paper, all questions) when the student has a
    // usable pack; fall back to the free trial only if no papers remain.
    let created = await createSelfPracticeSession({ session_type: "paid", subject: subj, board: brd, paper_type: ppr });
    if (!created.ok && created.code === "NO_PAPERS_REMAINING") {
      created = await createSelfPracticeSession({ session_type: "trial", subject: subj, board: brd, paper_type: ppr });
    }
    if (!created.ok) {
      setBusy(false);
      setStep(null);
      Alert.alert("Couldn't start setup", created.message);
      return;
    }
    const sessionId = created.data.session_id;

    setStep("Uploading question paper…");
    const qpUp = await uploadSelfPracticeMaterial(sessionId, "question_paper", qp.uri);
    if (!qpUp.ok) {
      setBusy(false);
      setStep(null);
      Alert.alert("Upload failed", qpUp.message);
      return;
    }

    setStep("Uploading mark scheme…");
    const msUp = await uploadSelfPracticeMaterial(sessionId, "mark_scheme", ms.uri);
    if (!msUp.ok) {
      setBusy(false);
      setStep(null);
      Alert.alert("Upload failed", msUp.message);
      return;
    }

    setStep("Starting marking…");
    const start = await startSelfPracticeSetup(sessionId);
    setBusy(false);
    setStep(null);
    if (!start.ok) {
      Alert.alert("Couldn't start setup", start.message);
      return;
    }
    nav.replace("SelfPracticeSession", { sessionId, preview: false, label: `${subj} · ${ppr}` });
  };

  return (
    <Screen>
      <NavBar onBack={() => nav.goBack()} backLabel="Practice" />
      <View style={styles.body}>
        <Serif style={styles.title}>Set up a paper</Serif>
        <Muted>Upload the question paper and the matching mark scheme (PDF).</Muted>

        <Card>
          <View style={styles.uploadRow}>
            <Body style={styles.uploadLabel}>Question paper</Body>
            <Chip tone={qp ? "sage" : "ink"}>{qp ? "Selected" : "Needed"}</Chip>
          </View>
          {qp ? <Muted>{qp.name}</Muted> : null}
          <Button title={qp ? "Choose a different PDF" : "Choose PDF"} kind="soft" size="sm" onPress={() => void pick(setQp)} />
        </Card>

        <Card>
          <View style={styles.uploadRow}>
            <Body style={styles.uploadLabel}>Mark scheme</Body>
            <Chip tone={ms ? "sage" : "ink"}>{ms ? "Selected" : "Needed"}</Chip>
          </View>
          {ms ? <Muted>{ms.name}</Muted> : null}
          <Button title={ms ? "Choose a different PDF" : "Choose PDF"} kind="soft" size="sm" onPress={() => void pick(setMs)} />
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
                placeholder="e.g. Further Pure Math 4PM1"
                placeholderTextColor={colors.ink4}
              />
            </View>
            <View style={styles.field}>
              <Text style={styles.fieldLabel}>Board</Text>
              <TextInput
                style={styles.input}
                value={board}
                onChangeText={setBoard}
                placeholder="e.g. Edexcel"
                placeholderTextColor={colors.ink4}
              />
            </View>
            <View style={styles.field}>
              <Text style={styles.fieldLabel}>Paper</Text>
              <TextInput
                style={styles.input}
                value={paperType}
                onChangeText={setPaperType}
                placeholder="e.g. P1 · Oct/Nov 2023"
                placeholderTextColor={colors.ink4}
              />
            </View>
          </View>
        </View>

        <View style={styles.note}>
          <View style={styles.dot} />
          <View style={styles.noteText}>
            <Body style={styles.noteTitle}>1 paper unlock when setup succeeds.</Body>
            <Muted>Free trial covers your first 2 questions.</Muted>
          </View>
        </View>

        <Button title={busy ? (step ?? "Setting up…") : "Set up · use 1 unlock"} full loading={busy} disabled={!ready} onPress={() => void setup()} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: spacing.lg, gap: spacing.lg },
  title: { fontSize: 24, fontWeight: "600" },
  uploadRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  uploadLabel: { color: colors.ink, fontWeight: "600", fontSize: 13 },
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
  note: { flexDirection: "row", gap: spacing.md, backgroundColor: colors.bg2, borderRadius: radius.card, padding: spacing.lg },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.accent, marginTop: 5 },
  noteText: { flex: 1, gap: 2 },
  noteTitle: { color: colors.ink, fontWeight: "600", fontSize: 13 },
});
