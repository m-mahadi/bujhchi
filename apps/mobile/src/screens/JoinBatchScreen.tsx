import { useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";

import { Banner, Body, Button, NavBar, Screen, Serif } from "../components/ui";
import { useNav, type ScreenProps } from "../navigation/Navigator";
import { joinBatch } from "../lib/student/batches";
import { JOIN_CODE_PATTERN } from "@bujhchi/contracts";
import { colors, radius, spacing } from "../theme/tokens";

type SubmitState =
  | { phase: "idle" }
  | { phase: "submitting" }
  | { phase: "error"; message: string }
  | { phase: "joined"; batchName: string; teacherName: string };

export function JoinBatchScreen(_props: ScreenProps) {
  const nav = useNav();
  const [code, setCode] = useState("");
  const [state, setState] = useState<SubmitState>({ phase: "idle" });

  const normalized = code.trim().toUpperCase();
  const canSubmit = JOIN_CODE_PATTERN.test(normalized) && state.phase !== "submitting";

  async function onSubmit() {
    if (state.phase === "submitting") return;
    if (!JOIN_CODE_PATTERN.test(normalized)) {
      setState({ phase: "error", message: "Enter the 10-character code your teacher gave you." });
      return;
    }

    setState({ phase: "submitting" });
    const result = await joinBatch(normalized);
    if (result.ok) {
      setState({ phase: "joined", batchName: result.data.batch_name, teacherName: result.data.teacher_name });
      setCode("");
      return;
    }
    setState({ phase: "error", message: messageForCode(result.code, result.message) });
  }

  return (
    <Screen contentStyle={styles.content}>
      <NavBar large={false} onBack={() => nav.goBack()} />

      <Serif style={styles.title}>Join a batch</Serif>
      <Body style={styles.subtitle}>
        Ask your teacher for the batch join code, then enter it here. They&apos;ll approve your request
        before assignments show up.
      </Body>

      {state.phase === "joined" ? (
        <Banner
          tone="sage"
          title={`Request sent to ${state.teacherName || "your teacher"}`}
          body={`You asked to join "${state.batchName}". Once ${state.teacherName || "your teacher"} accepts, this batch and its assignments will appear on your Home tab.`}
        >
          <Button title="Done" kind="soft" size="sm" style={styles.doneCta} onPress={() => nav.goBack()} />
        </Banner>
      ) : null}

      {state.phase === "error" ? <Text style={styles.error}>{state.message}</Text> : null}

      <View style={styles.fieldGroup}>
        <Text style={styles.label}>Join code</Text>
        <TextInput
          autoCapitalize="characters"
          autoCorrect={false}
          editable={state.phase !== "submitting"}
          maxLength={10}
          onChangeText={(value) => {
            setCode(value);
            if (state.phase === "error" || state.phase === "joined") setState({ phase: "idle" });
          }}
          placeholder="ABCDEFGHJK"
          placeholderTextColor={colors.ink4}
          style={styles.input}
          value={code}
        />
      </View>

      <Button
        title="Request to join"
        full
        disabled={!canSubmit}
        loading={state.phase === "submitting"}
        onPress={() => void onSubmit()}
        style={styles.cta}
      />
    </Screen>
  );
}

function messageForCode(code: string, fallback: string): string {
  switch (code) {
    case "JOIN_CODE_INVALID":
      return "That code didn't match an active batch. Double-check it with your teacher.";
    case "ALREADY_ENROLLED":
      return "You're already in this batch — check your Home tab.";
    case "ENROLLMENT_REMOVED":
      return "You can't rejoin this batch. Ask your teacher to re-add you.";
    case "RATE_LIMIT_EXCEEDED":
      return "Too many attempts. Wait a moment and try again.";
    case "VALIDATION_FAILED":
      return "Enter the 10-character code your teacher gave you.";
    default:
      return fallback;
  }
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: spacing.xl, gap: spacing.lg },
  title: { fontSize: 28, fontWeight: "600", lineHeight: 33 },
  subtitle: { fontSize: 14, lineHeight: 21, marginBottom: spacing.xs },
  error: {
    backgroundColor: colors.claySoft,
    borderColor: colors.clay,
    borderRadius: radius.row,
    borderWidth: 1,
    color: colors.ink,
    padding: spacing.md,
    fontSize: 13,
  },
  fieldGroup: { gap: 6 },
  label: {
    color: colors.ink3,
    fontSize: 11,
    fontWeight: "600",
    letterSpacing: 0.8,
    textTransform: "uppercase",
  },
  input: {
    backgroundColor: colors.surface,
    borderColor: colors.hairline,
    borderRadius: radius.row,
    borderWidth: 1,
    color: colors.ink,
    fontSize: 18,
    letterSpacing: 2,
    paddingHorizontal: spacing.lg,
    paddingVertical: 14,
  },
  cta: { marginTop: spacing.sm },
  doneCta: { alignSelf: "flex-start", marginTop: spacing.sm },
});
