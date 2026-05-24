import type { DocumentScannerPort, ScanResult } from "./DocumentScannerPort";

export class UnavailableDocumentScanner implements DocumentScannerPort {
  constructor(private readonly message: string) {}

  scan(): Promise<ScanResult | null> {
    throw new Error(this.message);
  }
}
