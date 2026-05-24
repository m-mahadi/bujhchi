import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import { Platform } from "react-native";
import type { DraftScan } from "../types";

export interface DocumentScannerPort {
  scanQuestionAnswer(questionItemId: string): Promise<DraftScan[]>;
}

export function createDocumentScanner(): DocumentScannerPort {
  return {
    async scanQuestionAnswer(questionItemId: string): Promise<DraftScan[]> {
      if (Platform.OS === "android") {
        const nativeScans = await tryMlKitScanner(questionItemId);
        if (nativeScans.length > 0) return nativeScans;
      }
      return pickFallbackEvidence(questionItemId);
    }
  };
}

async function tryMlKitScanner(questionItemId: string): Promise<DraftScan[]> {
  try {
    const scannerModule = await import("react-native-document-scanner-plugin");
    const scanner = scannerModule.default ?? scannerModule;
    const result = await scanner.scanDocument({ maxNumDocuments: 8 });
    const scans = result?.scannedImages ?? [];
    return scans.map((uri: string, index: number) => ({
      id: `${questionItemId}-scan-${Date.now()}-${index}`,
      uri,
      name: `answer-${questionItemId}-${index + 1}.jpg`,
      mimeType: "image/jpeg"
    }));
  } catch {
    return [];
  }
}

async function pickFallbackEvidence(questionItemId: string): Promise<DraftScan[]> {
  const imagePermission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (imagePermission.granted) {
    const image = await ImagePicker.launchImageLibraryAsync({
      allowsMultipleSelection: true,
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.9
    });
    if (!image.canceled && image.assets.length > 0) {
      return image.assets.map((asset, index) => ({
        id: `${questionItemId}-image-${Date.now()}-${index}`,
        uri: asset.uri,
        name: asset.fileName ?? `answer-${questionItemId}-${index + 1}.jpg`,
        mimeType: asset.mimeType ?? "image/jpeg"
      }));
    }
  }

  const file = await DocumentPicker.getDocumentAsync({
    copyToCacheDirectory: true,
    multiple: true,
    type: ["image/*", "application/pdf", "text/plain"]
  });
  if (file.canceled) return [];
  return file.assets.map((asset, index) => ({
    id: `${questionItemId}-file-${Date.now()}-${index}`,
    uri: asset.uri,
    name: asset.name,
    mimeType: asset.mimeType ?? "application/octet-stream"
  }));
}
