import { useEffect, useState } from "react";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";

import { Body, Button, Chip, Muted, Serif, Sheet } from "../components/ui";
import { formatShortDate } from "../lib/teacher/dashboard";
import {
  cancelTeacherDelivery,
  restoreTeacherDelivery,
  updateTeacherDeliveryDeadline,
} from "../lib/teacher/lifecycle";
import { colors, radius, spacing } from "../theme/tokens";

const DEADLINES = [
  { label: "24h", hours: 24 },
  { label: "48h", hours: 48 },
  { label: "72h", hours: 72 },
  { label: "7d", hours: 168 },
];

type Mode = "menu" | "deadline" | "restore-deadline";
type PendingAction = null | "cancel" | "deadline" | "restore";

export function isCancelledDeliveryStatus(status: string | null | undefined): boolean {
  const normalized = (status ?? "").toLowerCase();
  return normalized === "cancelled" || normalized === "canceled";
}

export function DeliveryLifecycleSheet({
  visible,
  deliveryId,
  title,
  status,
  deadline,
  onClose,
  onChanged,
}: {
  visible: boolean;
  deliveryId: string;
  title: string;
  status: string;
  deadline: string | null;
  onClose: () => void;
  onChanged: () => Promise<void> | void;
}) {
  const [mode, setMode] = useState<Mode>("menu");
  const [deadlineHours, setDeadlineHours] = useState(48);
  const [nextDeadline, setNextDeadline] = useState(() => deadlineFromNow(48));
  const [pending, setPending] = useState<PendingAction>(null);
  const [error, setError] = useState<string | null>(null);
  const cancelled = isCancelledDeliveryStatus(status);

  useEffect(() => {
    if (!visible) return;
    setMode("menu");
    setDeadlineHours(48);
    setNextDeadline(deadlineFromNow(48));
    setPending(null);
    setError(null);
  }, [visible, deliveryId]);

  const pickDeadline = (hours: number) => {
    setDeadlineHours(hours);
    setNextDeadline(deadlineFromNow(hours));
  };

  const finish = async () => {
    onClose();
    await onChanged();
  };

  const cancelDelivery = async () => {
    setPending("cancel");
    setError(null);
    const result = await cancelTeacherDelivery(deliveryId);
    setPending(null);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    await finish();
  };

  const confirmCancel = () => {
    Alert.alert("Cancel this delivery?", "Students stop seeing it, grades stay.", [
      { text: "Keep delivery", style: "cancel" },
      { text: "Cancel delivery", style: "destructive", onPress: () => void cancelDelivery() },
    ]);
  };

  const saveDeadline = async () => {
    setPending("deadline");
    setError(null);
    const result = await updateTeacherDeliveryDeadline(deliveryId, nextDeadline);
    setPending(null);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    await finish();
  };

  const restore = async (withDeadline: boolean) => {
    setPending("restore");
    setError(null);
    const result = await restoreTeacherDelivery(deliveryId, {
      deadline: withDeadline ? nextDeadline : undefined,
    });
    setPending(null);
    if (!result.ok) {
      if (result.code.toLowerCase().includes("deadline")) {
        setMode("restore-deadline");
      }
      setError(result.message);
      return;
    }
    await finish();
  };

  return (
    <Sheet visible={visible} onClose={pending ? () => undefined : onClose}>
      <View style={styles.header}>
        <View style={styles.headerCopy}>
          <Serif style={styles.title}>{title || "Delivery"}</Serif>
          <Muted>{deadline ? `Current deadline ${formatShortDate(deadline)}` : "No current deadline"}</Muted>
        </View>
        <Chip tone={cancelled ? "ink" : "accent"}>{cancelled ? "Cancelled" : "Open"}</Chip>
      </View>

      {mode === "menu" ? (
        cancelled ? (
          <Button
            title="Restore delivery"
            full
            loading={pending === "restore"}
            disabled={!deliveryId}
            onPress={() => void restore(false)}
          />
        ) : (
          <>
            <Button title="Change deadline" kind="soft" full onPress={() => setMode("deadline")} />
            <Button
              title="Cancel delivery"
              kind="danger"
              full
              loading={pending === "cancel"}
              disabled={!deliveryId}
              onPress={confirmCancel}
            />
          </>
        )
      ) : null}

      {mode === "deadline" || mode === "restore-deadline" ? (
        <View style={styles.deadlineBox}>
          <Muted>{mode === "deadline" ? "New deadline" : "Restore with new deadline"}</Muted>
          <View style={styles.pillRow}>
            {DEADLINES.map((option) => (
              <Pressable
                key={option.label}
                disabled={pending !== null}
                onPress={() => pickDeadline(option.hours)}
                style={[
                  styles.pill,
                  option.hours === deadlineHours && styles.pillActive,
                  pending !== null && styles.disabled,
                ]}
              >
                <Text style={[styles.pillText, option.hours === deadlineHours && styles.pillTextActive]}>
                  {option.label}
                </Text>
              </Pressable>
            ))}
          </View>
          <Muted>Due {new Date(nextDeadline).toLocaleString()}</Muted>
          <Button
            title={mode === "deadline" ? "Save deadline" : "Restore delivery"}
            full
            loading={pending === (mode === "deadline" ? "deadline" : "restore")}
            onPress={() => void (mode === "deadline" ? saveDeadline() : restore(true))}
          />
          <Button title="Back" kind="ghost" full disabled={pending !== null} onPress={() => setMode("menu")} />
        </View>
      ) : null}

      {error ? <Body style={styles.error}>{error}</Body> : null}
      <Button title="Close" kind="ghost" full disabled={pending !== null} onPress={onClose} />
    </Sheet>
  );
}

function deadlineFromNow(hours: number): string {
  return new Date(Date.now() + hours * 60 * 60 * 1000).toISOString();
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "flex-start", gap: spacing.md },
  headerCopy: { flex: 1, gap: spacing.xs },
  title: { fontSize: 18, fontWeight: "600" },
  deadlineBox: { gap: spacing.md },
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
  error: { color: colors.clay, textAlign: "center" },
});
