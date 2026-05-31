import { Platform } from "react-native";

import type { DocumentScannerPort } from "./DocumentScannerPort";
import { MlKitDocumentScanner } from "./MlKitDocumentScanner";
import { UnavailableDocumentScanner } from "./UnavailableDocumentScanner";
import { VisionKitDocumentScanner } from "./VisionKitDocumentScanner";

export function createDocumentScanner(): DocumentScannerPort {
  if (Platform.OS === "android") {
    return new MlKitDocumentScanner();
  }

  if (Platform.OS === "ios") {
    return new VisionKitDocumentScanner();
  }

  return new UnavailableDocumentScanner(
    "Document scanning is only available on Android (ML Kit) and iOS (VisionKit) development builds."
  );
}
