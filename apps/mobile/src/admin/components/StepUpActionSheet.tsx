import { useEffect, useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";

import { Body, Button, Muted, Serif, Sheet } from "../../components/ui";
import { colors, radius, spacing } from "../../theme/tokens";

export type StepUpActionValues = {
  amount: number | null;
  reason: string;
  password: string;
};

export function StepUpActionSheet({
  visible,
  title,
  body,
  amountLabel,
  submitTitle,
  onClose,
  onSubmit,
}: {
  visible: boolean;
  title: string;
  body?: string;
  amountLabel?: string;
  submitTitle: string;
  onClose: () => void;
  onSubmit: (values: StepUpActionValues) => Promise<void>;
}) {
  const [amountText, setAmountText] = useState("");
  const [reason, setReason] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!visible) {
      setAmountText("");
      setReason("");
      setPassword("");
      setError(null);
      setSubmitting(false);
    }
  }, [visible]);

  const close = () => {
    setAmountText("");
    setReason("");
    setPassword("");
    setError(null);
    setSubmitting(false);
    onClose();
  };

  const submit = async () => {
    let amount: number | null = null;
    if (amountLabel) {
      const parsed = Number.parseInt(amountText, 10);
      if (!Number.isFinite(parsed) || parsed <= 0) {
        setError("Enter a positive amount.");
        return;
      }
      amount = parsed;
    }
    if (!reason.trim()) {
      setError("Add a reason.");
      return;
    }
    if (!password) {
      setError("Enter your admin password.");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await onSubmit({ amount, reason: reason.trim(), password });
      close();
    } catch {
      setError("The request failed. Try again.");
    } finally {
      setSubmitting(false);
      setPassword("");
    }
  };

  return (
    <Sheet visible={visible} onClose={close}>
      <View style={styles.header}>
        <Serif style={styles.title}>{title}</Serif>
        {body ? <Muted>{body}</Muted> : null}
      </View>

      {amountLabel ? (
        <View style={styles.field}>
          <Body style={styles.label}>{amountLabel}</Body>
          <TextInput
            keyboardType="number-pad"
            onChangeText={setAmountText}
            placeholder="Amount"
            placeholderTextColor={colors.ink4}
            style={styles.input}
            value={amountText}
          />
        </View>
      ) : null}

      <View style={styles.field}>
        <Body style={styles.label}>Reason</Body>
        <TextInput
          multiline
          onChangeText={setReason}
          placeholder="Reason"
          placeholderTextColor={colors.ink4}
          style={[styles.input, styles.textArea]}
          value={reason}
        />
      </View>

      <View style={styles.field}>
        <Body style={styles.label}>Admin password</Body>
        <TextInput
          autoCapitalize="none"
          onChangeText={setPassword}
          placeholder="Password"
          placeholderTextColor={colors.ink4}
          secureTextEntry
          style={styles.input}
          value={password}
        />
      </View>

      {error ? <Body style={styles.error}>{error}</Body> : null}

      <View style={styles.actions}>
        <Button title="Cancel" kind="ghost" onPress={close} disabled={submitting} />
        <Button title={submitTitle} onPress={() => void submit()} loading={submitting} />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  header: { gap: spacing.xs },
  title: { fontSize: 18, fontWeight: "600" },
  field: { gap: spacing.xs },
  label: { color: colors.ink, fontSize: 13, fontWeight: "600" },
  input: {
    backgroundColor: colors.surface,
    borderColor: colors.hairlineStrong,
    borderRadius: radius.row,
    borderWidth: 1,
    color: colors.ink,
    minHeight: 48,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  textArea: { minHeight: 78, textAlignVertical: "top" },
  error: { color: colors.clay, fontSize: 13 },
  actions: { flexDirection: "row", gap: spacing.md, justifyContent: "flex-end" },
});
