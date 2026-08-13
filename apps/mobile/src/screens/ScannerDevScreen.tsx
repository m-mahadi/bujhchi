import { useMemo, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from "react-native";

import type { ScanResult } from "../scanner/DocumentScannerPort";
import { createDocumentScanner } from "../scanner/createDocumentScanner";

export function ScannerDevScreen({ onClose }: { onClose: () => void }) {
  const scanner = useMemo(() => createDocumentScanner(), []);
  const [scanResult, setScanResult] = useState<ScanResult | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isScanning, setIsScanning] = useState(false);

  async function scanAnswer() {
    setIsScanning(true);
    setErrorMessage(null);

    try {
      const result = await scanner.scan({ maxPages: 3 });
      if (result !== null) {
        setScanResult(result);
      }
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Document scanning failed.");
    } finally {
      setIsScanning(false);
    }
  }

  function clearScan() {
    setScanResult(null);
    setErrorMessage(null);
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="dark-content" backgroundColor={styles.safeArea.backgroundColor} />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <Text style={styles.title}>Answer Capture Spike</Text>
          <Text style={styles.subtitle}>Android ML Kit document scanner (dev only)</Text>
        </View>

        {errorMessage ? <Text style={styles.error}>{errorMessage}</Text> : null}

        {scanResult?.pages.map((page, index) => (
          <View key={`${page.uri}-${index}`} style={styles.page}>
            <Image source={{ uri: page.uri }} style={styles.preview} resizeMode="contain" />
            <Text style={styles.pageTitle}>Page {index + 1}</Text>
            <Text style={styles.metadata}>URI: {page.uri}</Text>
            <Text style={styles.metadata}>
              Dimensions: {page.width} x {page.height}
            </Text>
            <Text style={styles.metadata}>File size: {formatBytes(page.sizeBytes)}</Text>
          </View>
        ))}

        <View style={styles.actions}>
          <Pressable
            accessibilityRole="button"
            disabled={isScanning}
            onPress={scanAnswer}
            style={({ pressed }) => [
              styles.button,
              styles.primaryButton,
              (pressed || isScanning) && styles.buttonPressed,
            ]}
          >
            {isScanning ? (
              <ActivityIndicator color="#ffffff" />
            ) : (
              <Text style={styles.primaryButtonText}>
                {scanResult ? "Scan Again" : "Scan Answer"}
              </Text>
            )}
          </Pressable>

          {scanResult || errorMessage ? (
            <Pressable
              accessibilityRole="button"
              disabled={isScanning}
              onPress={clearScan}
              style={({ pressed }) => [
                styles.button,
                styles.secondaryButton,
                (pressed || isScanning) && styles.buttonPressed,
              ]}
            >
              <Text style={styles.secondaryButtonText}>Clear</Text>
            </Pressable>
          ) : null}

          <Pressable
            accessibilityRole="button"
            onPress={onClose}
            style={({ pressed }) => [
              styles.button,
              styles.secondaryButton,
              pressed && styles.buttonPressed,
            ]}
          >
            <Text style={styles.secondaryButtonText}>Back to home</Text>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function formatBytes(sizeBytes: number): string {
  if (sizeBytes === 0) {
    return "Unavailable";
  }

  if (sizeBytes < 1024) {
    return `${sizeBytes} B`;
  }

  const sizeKb = sizeBytes / 1024;
  if (sizeKb < 1024) {
    return `${sizeKb.toFixed(1)} KB`;
  }

  return `${(sizeKb / 1024).toFixed(2)} MB`;
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#f7f7f2",
  },
  content: {
    gap: 18,
    padding: 18,
    paddingBottom: 32,
  },
  header: {
    gap: 4,
  },
  title: {
    color: "#202124",
    fontSize: 24,
    fontWeight: "700",
  },
  subtitle: {
    color: "#5f6368",
    fontSize: 15,
  },
  error: {
    backgroundColor: "#fde8e7",
    borderColor: "#d93025",
    borderRadius: 6,
    borderWidth: 1,
    color: "#8c1d18",
    padding: 12,
  },
  page: {
    gap: 8,
    width: "100%",
  },
  preview: {
    aspectRatio: 0.75,
    backgroundColor: "#ffffff",
    borderColor: "#d9dce1",
    borderRadius: 6,
    borderWidth: 1,
    width: "100%",
  },
  pageTitle: {
    color: "#202124",
    fontSize: 16,
    fontWeight: "700",
  },
  metadata: {
    color: "#3c4043",
    fontSize: 13,
  },
  actions: {
    gap: 10,
  },
  button: {
    alignItems: "center",
    borderRadius: 6,
    minHeight: 48,
    justifyContent: "center",
    paddingHorizontal: 18,
  },
  primaryButton: {
    backgroundColor: "#1a73e8",
  },
  secondaryButton: {
    backgroundColor: "#ffffff",
    borderColor: "#9aa0a6",
    borderWidth: 1,
  },
  buttonPressed: {
    opacity: 0.75,
  },
  primaryButtonText: {
    color: "#ffffff",
    fontSize: 16,
    fontWeight: "700",
  },
  secondaryButtonText: {
    color: "#202124",
    fontSize: 16,
    fontWeight: "700",
  },
});
