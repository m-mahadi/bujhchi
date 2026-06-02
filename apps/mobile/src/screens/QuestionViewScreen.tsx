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

import { fetchStudentDelivery, formatDeadline } from "../lib/student/deliveries";
import type { StudentDeliveryDetailResponse } from "../lib/student/deliveries";
import { colors, radius, spacing } from "../theme/tokens";

type QuestionViewScreenProps = {
  deliveryId: string;
  onBack: () => void;
  onCapture: (questionNumber: string) => void;
};

type LoadState =
  | { phase: "loading" }
  | { phase: "error"; message: string }
  | { phase: "ready"; detail: StudentDeliveryDetailResponse };

export function QuestionViewScreen({ deliveryId, onBack, onCapture }: QuestionViewScreenProps) {
  const [state, setState] = useState<LoadState>({ phase: "loading" });

  const load = useCallback(async () => {
    setState({ phase: "loading" });
    const result = await fetchStudentDelivery(deliveryId);
    if (result.ok) {
      setState({ phase: "ready", detail: result.data });
    } else {
      setState({ phase: "error", message: result.message });
    }
  }, [deliveryId]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.navRow}>
        <Pressable
          accessibilityRole="button"
          onPress={onBack}
          style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}
        >
          <Text style={styles.backText}>‹ Assignments</Text>
        </Pressable>
      </View>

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
          data={state.detail.questions}
          keyExtractor={(item) => `${item.display_order}-${item.question_number}`}
          contentContainerStyle={styles.listContent}
          ListHeaderComponent={
            <View style={styles.headerBlock}>
              <Text style={styles.title}>{state.detail.assignment_title}</Text>
              <Text style={styles.meta}>
                {state.detail.question_count} questions · {state.detail.total_max_marks} marks
              </Text>
              <Text style={styles.deadline}>Due {formatDeadline(state.detail.deadline)}</Text>
            </View>
          }
          renderItem={({ item }) => (
            <View style={styles.card}>
              <View style={styles.cardTopRow}>
                <Text style={styles.qChip}>Q{item.question_number}</Text>
                <Text style={styles.marksChip}>{item.max_marks} marks</Text>
              </View>
              <Text style={styles.questionText}>{item.question_text}</Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => onCapture(item.question_number)}
                style={({ pressed }) => [styles.uploadButton, pressed && styles.pressed]}
              >
                <Text style={styles.uploadButtonText}>
                  Upload Answer for Q{item.question_number}
                </Text>
              </Pressable>
            </View>
          )}
        />
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  navRow: {
    flexDirection: "row",
    paddingHorizontal: spacing.lg,
    // Clear the Android status bar (core SafeAreaView has no top inset there);
    // matches LoginScreen's top padding.
    paddingTop: 48,
  },
  backButton: {
    minHeight: 36,
    justifyContent: "center",
  },
  backText: {
    color: colors.accent,
    fontSize: 15,
    fontWeight: "500",
  },
  center: {
    alignItems: "center",
    flex: 1,
    gap: spacing.md,
    justifyContent: "center",
    paddingHorizontal: spacing.xl,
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
  listContent: {
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.xxl,
  },
  headerBlock: {
    gap: spacing.xs,
    paddingHorizontal: spacing.xs,
    paddingTop: spacing.sm,
    paddingBottom: spacing.sm,
  },
  title: {
    color: colors.ink,
    fontSize: 24,
    fontWeight: "500",
  },
  meta: {
    color: colors.ink3,
    fontSize: 13,
  },
  deadline: {
    color: colors.accent,
    fontSize: 13,
    fontWeight: "500",
  },
  card: {
    backgroundColor: colors.surface,
    borderColor: colors.hairline,
    borderRadius: radius.card,
    borderWidth: 1,
    gap: spacing.md,
    padding: spacing.lg,
  },
  cardTopRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: spacing.sm,
  },
  qChip: {
    backgroundColor: colors.surface2,
    borderRadius: radius.pill,
    color: colors.ink2,
    fontSize: 12,
    fontWeight: "600",
    overflow: "hidden",
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  marksChip: {
    backgroundColor: colors.accentSoft,
    borderRadius: radius.pill,
    color: colors.accent,
    fontSize: 12,
    fontWeight: "600",
    overflow: "hidden",
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  questionText: {
    color: colors.ink,
    fontSize: 16,
    lineHeight: 24,
  },
  uploadButton: {
    alignItems: "center",
    borderColor: colors.accent,
    borderRadius: radius.row,
    borderStyle: "dashed",
    borderWidth: 1.5,
    justifyContent: "center",
    minHeight: 44,
  },
  uploadButtonText: {
    color: colors.accent,
    fontSize: 14,
    fontWeight: "600",
  },
  pressed: {
    opacity: 0.8,
  },
});
