import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  SafeAreaView,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { fetchStudentDeliveries, formatDeadline } from "../lib/student/deliveries";
import type { StudentDeliveryListItem } from "../lib/student/deliveries";
import { colors, radius, spacing } from "../theme/tokens";

type StudentDashboardScreenProps = {
  onOpenDelivery: (deliveryId: string) => void;
  onLogout: () => Promise<void>;
  onOpenScannerDev?: () => void;
};

type LoadState =
  | { phase: "loading" }
  | { phase: "error"; message: string }
  | { phase: "ready"; deliveries: StudentDeliveryListItem[] };

const STATUS_LABELS: Record<string, { label: string; color: string }> = {
  not_started: { label: "Not started", color: colors.ink3 },
  in_progress: { label: "In progress", color: colors.straw },
  submitted: { label: "Submitted", color: colors.sage },
  locked_for_processing: { label: "Processing", color: colors.ink3 },
  results_ready: { label: "Results ready", color: colors.accent },
  missed_not_submitted: { label: "Missed", color: colors.clay },
};

function statusFor(status: string): { label: string; color: string } {
  return STATUS_LABELS[status] ?? { label: status, color: colors.ink3 };
}

export function StudentDashboardScreen({
  onOpenDelivery,
  onLogout,
  onOpenScannerDev,
}: StudentDashboardScreenProps) {
  const [state, setState] = useState<LoadState>({ phase: "loading" });

  const load = useCallback(async () => {
    setState({ phase: "loading" });
    const result = await fetchStudentDeliveries();
    if (result.ok) {
      setState({ phase: "ready", deliveries: result.data });
    } else {
      setState({ phase: "error", message: result.message });
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <Text style={styles.brand}>Bujhchi</Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => void onLogout()}
          style={({ pressed }) => [styles.signOut, pressed && styles.pressed]}
        >
          <Text style={styles.signOutText}>Sign out</Text>
        </Pressable>
      </View>

      <Text style={styles.title}>Your assignments</Text>

      {state.phase === "loading" ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.accent} />
        </View>
      ) : null}

      {state.phase === "error" ? (
        <View style={styles.center}>
          <Text style={styles.errorText}>{state.message}</Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => void load()}
            style={({ pressed }) => [styles.retry, pressed && styles.pressed]}
          >
            <Text style={styles.retryText}>Try again</Text>
          </Pressable>
        </View>
      ) : null}

      {state.phase === "ready" ? (
        <FlatList
          data={state.deliveries}
          keyExtractor={(item) => item.delivery_id}
          contentContainerStyle={styles.listContent}
          ListEmptyComponent={
            <View style={styles.center}>
              <Text style={styles.emptyTitle}>No assignments yet</Text>
              <Text style={styles.emptySubtitle}>
                When your teacher delivers an assignment, it shows up here.
              </Text>
            </View>
          }
          renderItem={({ item }) => {
            const status = statusFor(item.submission_status);
            return (
              <Pressable
                accessibilityRole="button"
                onPress={() => onOpenDelivery(item.delivery_id)}
                style={({ pressed }) => [styles.card, pressed && styles.pressed]}
              >
                <View style={styles.cardTopRow}>
                  <Text style={styles.batchChip} numberOfLines={1}>
                    {item.batch_name}
                  </Text>
                  <Text style={[styles.statusChip, { color: status.color }]}>{status.label}</Text>
                </View>
                <Text style={styles.cardTitle}>{item.assignment_title}</Text>
                <Text style={styles.cardMeta}>
                  {item.question_count} questions · {item.total_max_marks} marks
                </Text>
                <Text style={styles.cardDeadline}>Due {formatDeadline(item.deadline)}</Text>
              </Pressable>
            );
          }}
        />
      ) : null}

      {__DEV__ && onOpenScannerDev ? (
        <Pressable
          accessibilityRole="button"
          onPress={onOpenScannerDev}
          style={({ pressed }) => [styles.devButton, pressed && styles.pressed]}
        >
          <Text style={styles.devButtonText}>Open scanner (dev)</Text>
        </Pressable>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  header: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: spacing.xl,
    // Clear the Android status bar (core SafeAreaView has no top inset there);
    // matches LoginScreen's top padding.
    paddingTop: 48,
  },
  brand: {
    color: colors.ink,
    fontSize: 17,
    fontWeight: "600",
  },
  signOut: {
    minHeight: 36,
    justifyContent: "center",
  },
  signOutText: {
    color: colors.ink3,
    fontSize: 14,
  },
  title: {
    color: colors.ink,
    fontSize: 26,
    fontWeight: "500",
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.lg,
    paddingBottom: spacing.sm,
  },
  center: {
    alignItems: "center",
    flex: 1,
    gap: spacing.md,
    justifyContent: "center",
    paddingHorizontal: spacing.xl,
    paddingVertical: 48,
  },
  errorText: {
    color: colors.ink2,
    fontSize: 15,
    lineHeight: 22,
    textAlign: "center",
  },
  retry: {
    backgroundColor: colors.accent,
    borderRadius: radius.row,
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: spacing.xl,
  },
  retryText: {
    color: colors.bg,
    fontSize: 15,
    fontWeight: "600",
  },
  emptyTitle: {
    color: colors.ink,
    fontSize: 18,
    fontWeight: "500",
  },
  emptySubtitle: {
    color: colors.ink3,
    fontSize: 14,
    lineHeight: 21,
    textAlign: "center",
  },
  listContent: {
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xxl,
    flexGrow: 1,
  },
  card: {
    backgroundColor: colors.surface,
    borderColor: colors.hairline,
    borderRadius: radius.card,
    borderWidth: 1,
    gap: spacing.sm,
    padding: spacing.lg,
  },
  cardTopRow: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  batchChip: {
    color: colors.ink3,
    flexShrink: 1,
    fontSize: 12,
  },
  statusChip: {
    fontSize: 12,
    fontWeight: "600",
  },
  cardTitle: {
    color: colors.ink,
    fontSize: 18,
    fontWeight: "500",
  },
  cardMeta: {
    color: colors.ink3,
    fontSize: 13,
  },
  cardDeadline: {
    color: colors.accent,
    fontSize: 13,
    fontWeight: "500",
  },
  pressed: {
    opacity: 0.8,
  },
  devButton: {
    alignItems: "center",
    borderColor: colors.hairlineStrong,
    borderRadius: radius.row,
    borderWidth: 1,
    justifyContent: "center",
    marginBottom: spacing.lg,
    marginHorizontal: spacing.lg,
    minHeight: 44,
  },
  devButtonText: {
    color: colors.ink2,
    fontSize: 13,
    fontWeight: "600",
  },
});
