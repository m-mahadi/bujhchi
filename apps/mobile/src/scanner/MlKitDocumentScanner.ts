import { Platform } from "react-native";

import type { DocumentScannerPort, ScanResult } from "./DocumentScannerPort";
import { scanWithDocumentScannerPlugin } from "./documentScannerPlugin";

/** Android implementation via Google ML Kit in the native plugin. */
export class MlKitDocumentScanner implements DocumentScannerPort {
  async scan(options: { maxPages?: number } = {}): Promise<ScanResult | null> {
    if (Platform.OS !== "android") {
      throw new Error("ML Kit document scanning is only configured for Android.");
    }

    return scanWithDocumentScannerPlugin(options);
  }
}
