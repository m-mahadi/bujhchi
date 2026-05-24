import { Platform } from "react-native";

import type { DocumentScannerPort } from "./DocumentScannerPort";
import { MlKitDocumentScanner } from "./MlKitDocumentScanner";
import { UnavailableDocumentScanner } from "./UnavailableDocumentScanner";

export function createDocumentScanner(): DocumentScannerPort {
  if (Platform.OS === "android") {
    return new MlKitDocumentScanner();
  }

  return new UnavailableDocumentScanner(
    "This spike only configures ML Kit document scanning for Android."
  );
}
