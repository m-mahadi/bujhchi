import * as FileSystem from "expo-file-system/legacy";
import { Image, Platform } from "react-native";

import type { DocumentScannerPort, ScanResult, ScannedPage } from "./DocumentScannerPort";

type ScannerModule = typeof import("react-native-document-scanner-plugin");

export class MlKitDocumentScanner implements DocumentScannerPort {
  async scan(options: { maxPages?: number } = {}): Promise<ScanResult | null> {
    if (Platform.OS !== "android") {
      throw new Error("ML Kit document scanning is only configured for Android in this spike.");
    }

    const scannerModule = await loadScannerModule();
    if (typeof scannerModule.default?.scanDocument !== "function") {
      throw new Error(
        "The native document scanner module is unavailable in this development build."
      );
    }

    const maxPages = options.maxPages ?? 1;
    const response = await scannerModule.default.scanDocument({
      maxNumDocuments: maxPages,
      responseType: scannerModule.ResponseType.ImageFilePath
    });

    if (response.status === scannerModule.ScanDocumentResponseStatus.Cancel) {
      return null;
    }

    if (response.status !== scannerModule.ScanDocumentResponseStatus.Success) {
      throw new Error("Document scanning failed before returning images.");
    }

    const uris = response.scannedImages ?? [];
    if (uris.length === 0) {
      throw new Error("Document scanning finished without returning any JPEG pages.");
    }

    const pages = await Promise.all(uris.map((uri) => readScannedPage(uri)));

    return { pages };
  }
}

async function loadScannerModule(): Promise<ScannerModule> {
  try {
    return await import("react-native-document-scanner-plugin");
  } catch (error) {
    throw new Error(
      "A development build with the native document scanner module is required. Expo Go or an unlinked native module cannot run this scanner.",
      { cause: error }
    );
  }
}

async function readScannedPage(uri: string): Promise<ScannedPage> {
  const [dimensions, sizeBytes] = await Promise.all([readImageDimensions(uri), readFileSize(uri)]);

  return {
    uri,
    width: dimensions.width,
    height: dimensions.height,
    sizeBytes
  };
}

async function readFileSize(uri: string): Promise<number> {
  try {
    const fileInfo = await FileSystem.getInfoAsync(uri);
    if (fileInfo.exists && typeof fileInfo.size === "number") {
      return fileInfo.size;
    }
  } catch {
    // Some Android content URIs are not readable through FileSystem.
  }

  try {
    const response = await fetch(uri);
    const blob = await response.blob();
    return blob.size;
  } catch {
    return 0;
  }
}

function readImageDimensions(uri: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    Image.getSize(
      uri,
      (width, height) => resolve({ width, height }),
      (error) => reject(error)
    );
  });
}
