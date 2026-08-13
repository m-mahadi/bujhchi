import { Platform } from "react-native";

import type { DocumentScannerPort, ScanResult } from "./DocumentScannerPort";
import { scanWithDocumentScannerPlugin } from "./documentScannerPlugin";

/** iOS implementation via Apple VisionKit (`VNDocumentCameraViewController`) in the native plugin. */
export class VisionKitDocumentScanner implements DocumentScannerPort {
  async scan(options: { maxPages?: number } = {}): Promise<ScanResult | null> {
    if (Platform.OS !== "ios") {
      throw new Error("VisionKit document scanning is only configured for iOS.");
    }

    return scanWithDocumentScannerPlugin(options);
  }
}
