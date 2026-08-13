import { useCallback, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from "react-native";

import { Body, Button, Chip, Muted, NavBar, Screen, Serif } from "../components/ui";
import { useNav, type ScreenProps } from "../navigation/Navigator";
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

/**
 * Generic camera-first answer capture. Collects up to {@link MAX_PAGES} scanned
 * pages, then hands the {@link CapturedAnswer} back to the caller via
 * `params.onConfirm` (the caller decides whether to store it for a batch
 * delivery or upload it for self-practice) and pops the stack.
 */
export function TakeScreen({ params }: ScreenProps) {
  const nav = useNav();
  const questionNumber = String(params.questionNumber ?? "");
  const assignmentTitle = typeof params.assignmentTitle === "string" ? params.assignmentTitle : "";
  const onConfirm = params.onConfirm as ((answer: CapturedAnswer) => void) | undefined;
  const createScanner = params.createScanner as (() => DocumentScannerPort) | undefined;

  const scanner = useMemo(() => (createScanner ?? createDocumentScanner)(), [createScanner]);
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
    if (remaining <= 0) return;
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
    if (!canConfirm(pages)) return;
    onConfirm?.(buildCapturedAnswer(questionNumber, pages));
    nav.goBack();
  }, [nav, onConfirm, pages, questionNumber]);

  const confirmable = canConfirm(pages);

  return (
    <Screen scroll={false}>
      <NavBar
        onBack={() => nav.goBack()}
        backLabel="Cancel"
        trailing={<Muted>{pages.length} / {MAX_PAGES}</Muted>}
      />

      <View style={styles.intro}>
        <View style={styles.chips}>
          <Chip tone="ink">Q{questionNumber}</Chip>
          {assignmentTitle ? <Chip ghost>{assignmentTitle}</Chip> : null}
        </View>
        <Serif style={styles.title}>Photograph your answer</Serif>
        <Muted>Flat surface, well lit, whole answer including working in frame. Add up to {MAX_PAGES} pages.</Muted>
        {error ? <Text style={styles.error}>{error}</Text> : null}
      </View>

      <Screen contentStyle={styles.list}>
        {pages.length === 0 && !isScanning ? (
          <View style={styles.empty}>
            <Muted>No pages yet. Take a photo of your answer.</Muted>
          </View>
        ) : null}

        {pages.map((page, index) => {
          const over = isOversize(page.file_size_bytes);
          return (
            <View key={page.id} style={styles.card}>
              <Image source={{ uri: page.uri }} style={styles.preview} resizeMode="contain" />
              <View style={styles.cardRow}>
                <Body style={styles.pageLabel}>Page {index + 1}</Body>
                <Text style={[styles.pageSize, over && styles.pageSizeOver]}>{formatBytes(page.file_size_bytes)}</Text>
              </View>
              {over ? <Text style={styles.overWarning}>Over 2 MB — retake in better light before confirming.</Text> : null}
              <View style={styles.controls}>
                <Ctrl label="↑" disabled={index === 0} onPress={() => setPages((c) => movePage(c, page.id, -1))} />
                <Ctrl label="↓" disabled={index === pages.length - 1} onPress={() => setPages((c) => movePage(c, page.id, 1))} />
                <Ctrl label="Delete" onPress={() => setPages((c) => removePage(c, page.id))} />
              </View>
            </View>
          );
        })}

        {remaining > 0 ? (
          <Pressable
            accessibilityRole="button"
            disabled={isScanning}
            onPress={() => void scan()}
            style={({ pressed }) => [styles.addTile, (pressed || isScanning) && styles.dim]}
          >
            {isScanning ? (
              <ActivityIndicator color={colors.accent} />
            ) : (
              <Text style={styles.addTileText}>{pages.length === 0 ? "+ Take photo" : `+ Add page (${remaining} left)`}</Text>
            )}
          </Pressable>
        ) : (
          <Muted style={styles.center}>Maximum {MAX_PAGES} pages reached.</Muted>
        )}
      </Screen>

      <View style={styles.footer}>
        <Button
          title={`Confirm ${pages.length > 0 ? `${pages.length} page${pages.length > 1 ? "s" : ""}` : "answer"}`}
          full
          disabled={!confirmable || isScanning}
          onPress={confirm}
        />
      </View>
    </Screen>
  );
}

function Ctrl({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: Boolean(disabled) }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.ctrl, disabled && styles.ctrlDisabled, pressed && !disabled && styles.dim]}
    >
      <Text style={[styles.ctrlText, disabled && styles.ctrlTextDisabled]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  intro: { paddingHorizontal: spacing.lg, gap: spacing.xs, paddingBottom: spacing.sm },
  chips: { flexDirection: "row", gap: spacing.sm },
  title: { fontSize: 20, fontWeight: "600", marginTop: spacing.xs },
  error: {
    backgroundColor: colors.claySoft,
    borderColor: colors.clay,
    borderRadius: radius.row,
    borderWidth: 1,
    color: colors.ink,
    fontSize: 13,
    marginTop: spacing.sm,
    padding: spacing.md,
  },
  list: { paddingHorizontal: spacing.lg, gap: spacing.md, paddingTop: spacing.sm },
  empty: { alignItems: "center", paddingVertical: 32 },
  card: {
    backgroundColor: colors.surface,
    borderColor: colors.hairline,
    borderRadius: radius.card,
    borderWidth: 1,
    gap: spacing.sm,
    padding: spacing.md,
  },
  preview: { aspectRatio: 0.75, backgroundColor: colors.bg2, borderRadius: radius.row, width: "100%" },
  cardRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  pageLabel: { color: colors.ink, fontSize: 15, fontWeight: "500" },
  pageSize: { color: colors.ink3, fontSize: 12 },
  pageSizeOver: { color: colors.clay, fontWeight: "600" },
  overWarning: { color: colors.clay, fontSize: 12, lineHeight: 17 },
  controls: { flexDirection: "row", gap: spacing.sm },
  ctrl: {
    alignItems: "center",
    borderColor: colors.hairlineStrong,
    borderRadius: radius.row,
    borderWidth: 1,
    justifyContent: "center",
    minHeight: 44,
    minWidth: 64,
    paddingHorizontal: spacing.md,
  },
  ctrlDisabled: { opacity: 0.4 },
  ctrlText: { color: colors.ink2, fontSize: 14, fontWeight: "600" },
  ctrlTextDisabled: { color: colors.ink4 },
  addTile: {
    alignItems: "center",
    borderColor: colors.hairlineStrong,
    borderRadius: radius.card,
    borderStyle: "dashed",
    borderWidth: 1.5,
    justifyContent: "center",
    minHeight: 64,
  },
  addTileText: { color: colors.accent, fontSize: 15, fontWeight: "600" },
  dim: { opacity: 0.7 },
  center: { textAlign: "center" },
  footer: { borderTopColor: colors.hairline, borderTopWidth: 1, padding: spacing.lg },
});
