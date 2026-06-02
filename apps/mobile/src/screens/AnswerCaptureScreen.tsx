import { useCallback, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

import type { DocumentScannerPort } from "../scanner/DocumentScannerPort";
import { createDocumentScanner } from "../scanner/createDocumentScanner";
import {
  appendPages,
  buildCapturedAnswer,
  canConfirm,
  formatBytes,
  isOversize,
  movePage,
  remainingCapacity,
  removePage,
  scannedToDraftPages,
} from "../lib/capture/pages";
import { MAX_PAGES, type CapturedAnswer, type DraftPage } from "../lib/capture/types";
import { colors, radius, spacing } from "../theme/tokens";

type AnswerCaptureScreenProps = {
  questionNumber: string;
  onCancel: () => void;
  onConfirm: (answer: CapturedAnswer) => void;
  /** Injectable for tests; defaults to the platform document scanner. */
  createScanner?: () => DocumentScannerPort;
};

export function AnswerCaptureScreen({
  questionNumber,
  onCancel,
  onConfirm,
  createScanner,
}: AnswerCaptureScreenProps) {
  const scanner = useMemo(
    () => (createScanner ?? createDocumentScanner)(),
    [createScanner],
  );
  const [pages, setPages] = useState<DraftPage[]>([]);
  const [isScanning, setIsScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const idCounter = useRef(0);
  const makeId = useCallback(() => {
    idCounter.current += 1;
    return `p${idCounter.current}`;
  }, []);

  const remaining = remainingCapacity(pages);

  const scan = useCallback(async () => {
    if (remaining <= 0) {
      return;
    }
    setIsScanning(true);
    setError(null);
    try {
      const result = await scanner.scan({ maxPages: remaining });
      if (result && result.pages.length > 0) {
        const drafts = scannedToDraftPages(result.pages, makeId);
        setPages((current) => appendPages(current, drafts));
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Document scanning failed.");
    } finally {
      setIsScanning(false);
    }
  }, [makeId, remaining, scanner]);

  const confirm = useCallback(() => {
    if (!canConfirm(pages)) {
      return;
    }
    onConfirm(buildCapturedAnswer(questionNumber, pages));
  }, [onConfirm, pages, questionNumber]);

  const confirmable = canConfirm(pages);

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.navRow}>
        <Pressable
          accessibilityRole="button"
          onPress={onCancel}
          style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}
        >
          <Text style={styles.backText}>‹ Cancel</Text>
        </Pressable>
        <Text style={styles.pageCount}>
          {pages.length} / {MAX_PAGES} pages
        </Text>
      </View>

      <Text style={styles.title}>Upload answer · Q{questionNumber}</Text>
      <Text style={styles.subtitle}>
        Photograph your full handwritten answer. Add up to {MAX_PAGES} pages, reorder or retake,
        then confirm.
      </Text>

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <ScrollView contentContainerStyle={styles.listContent}>
        {pages.length === 0 && !isScanning ? (
          <View style={styles.empty}>
            <Text style={styles.emptyText}>No pages yet. Take a photo of your answer.</Text>
          </View>
        ) : null}

        {pages.map((page, index) => {
          const over = isOversize(page.file_size_bytes);
          return (
            <View key={page.id} style={styles.card}>
              <Image source={{ uri: page.uri }} style={styles.preview} resizeMode="contain" />
              <View style={styles.cardRow}>
                <Text style={styles.pageLabel}>Page {index + 1}</Text>
                <Text style={[styles.pageSize, over && styles.pageSizeOver]}>
                  {formatBytes(page.file_size_bytes)}
                </Text>
              </View>
              {over ? (
                <Text style={styles.overWarning}>
                  Over 2 MB — retake this page in better light before confirming.
                </Text>
              ) : null}
              <View style={styles.cardControls}>
                <CtrlButton
                  label="↑"
                  disabled={index === 0}
                  onPress={() => setPages((current) => movePage(current, page.id, -1))}
                />
                <CtrlButton
                  label="↓"
                  disabled={index === pages.length - 1}
                  onPress={() => setPages((current) => movePage(current, page.id, 1))}
                />
                <CtrlButton
                  label="Delete"
                  onPress={() => setPages((current) => removePage(current, page.id))}
                />
              </View>
            </View>
          );
        })}

        {remaining > 0 ? (
          <Pressable
            accessibilityRole="button"
            disabled={isScanning}
            onPress={() => void scan()}
            style={({ pressed }) => [styles.addTile, (pressed || isScanning) && styles.pressed]}
          >
            {isScanning ? (
              <ActivityIndicator color={colors.accent} />
            ) : (
              <Text style={styles.addTileText}>
                {pages.length === 0 ? "+ Take photo" : `+ Add page (${remaining} left)`}
              </Text>
            )}
          </Pressable>
        ) : (
          <Text style={styles.maxNote}>Maximum {MAX_PAGES} pages reached.</Text>
        )}
      </ScrollView>

      <View style={styles.footer}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: !confirmable }}
          disabled={!confirmable}
          onPress={confirm}
          style={({ pressed }) => [
            styles.confirmButton,
            !confirmable && styles.confirmDisabled,
            pressed && confirmable && styles.pressed,
          ]}
        >
          <Text style={[styles.confirmText, !confirmable && styles.confirmTextDisabled]}>
            Confirm {pages.length > 0 ? `${pages.length} page${pages.length > 1 ? "s" : ""}` : "answer"}
          </Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

function CtrlButton({
  label,
  onPress,
  disabled,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: Boolean(disabled) }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.ctrl,
        disabled && styles.ctrlDisabled,
        pressed && !disabled && styles.pressed,
      ]}
    >
      <Text style={[styles.ctrlText, disabled && styles.ctrlTextDisabled]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  navRow: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: spacing.lg,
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
  pageCount: {
    color: colors.ink3,
    fontSize: 13,
  },
  title: {
    color: colors.ink,
    fontSize: 24,
    fontWeight: "500",
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
  },
  subtitle: {
    color: colors.ink3,
    fontSize: 13,
    lineHeight: 19,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xs,
  },
  error: {
    backgroundColor: colors.claySoft,
    color: colors.ink,
    borderRadius: radius.row,
    fontSize: 13,
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    padding: spacing.md,
  },
  listContent: {
    gap: spacing.md,
    padding: spacing.lg,
  },
  empty: {
    alignItems: "center",
    paddingVertical: 32,
  },
  emptyText: {
    color: colors.ink3,
    fontSize: 14,
    textAlign: "center",
  },
  card: {
    backgroundColor: colors.surface,
    borderColor: colors.hairline,
    borderRadius: radius.card,
    borderWidth: 1,
    gap: spacing.sm,
    padding: spacing.md,
  },
  preview: {
    aspectRatio: 0.75,
    backgroundColor: colors.bg2,
    borderRadius: radius.row,
    width: "100%",
  },
  cardRow: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
  },
  pageLabel: {
    color: colors.ink,
    fontSize: 15,
    fontWeight: "500",
  },
  pageSize: {
    color: colors.ink3,
    fontSize: 12,
  },
  pageSizeOver: {
    color: colors.clay,
    fontWeight: "600",
  },
  overWarning: {
    color: colors.clay,
    fontSize: 12,
    lineHeight: 17,
  },
  cardControls: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  ctrl: {
    alignItems: "center",
    borderColor: colors.hairlineStrong,
    borderRadius: radius.row,
    borderWidth: 1,
    justifyContent: "center",
    minHeight: 40,
    minWidth: 56,
    paddingHorizontal: spacing.md,
  },
  ctrlDisabled: {
    opacity: 0.4,
  },
  ctrlText: {
    color: colors.ink2,
    fontSize: 14,
    fontWeight: "600",
  },
  ctrlTextDisabled: {
    color: colors.ink4,
  },
  addTile: {
    alignItems: "center",
    borderColor: colors.hairlineStrong,
    borderRadius: radius.card,
    borderStyle: "dashed",
    borderWidth: 1.5,
    justifyContent: "center",
    minHeight: 64,
  },
  addTileText: {
    color: colors.accent,
    fontSize: 15,
    fontWeight: "600",
  },
  maxNote: {
    color: colors.ink3,
    fontSize: 13,
    textAlign: "center",
  },
  footer: {
    borderTopColor: colors.hairline,
    borderTopWidth: 1,
    padding: spacing.lg,
  },
  confirmButton: {
    alignItems: "center",
    backgroundColor: colors.accent,
    borderRadius: radius.row,
    justifyContent: "center",
    minHeight: 50,
  },
  confirmDisabled: {
    backgroundColor: colors.surface2,
  },
  confirmText: {
    color: colors.bg,
    fontSize: 16,
    fontWeight: "600",
  },
  confirmTextDisabled: {
    color: colors.ink4,
  },
  pressed: {
    opacity: 0.8,
  },
});
