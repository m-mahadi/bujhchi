export interface ScannedPage {
  uri: string;
  width: number;
  height: number;
  sizeBytes: number;
}

export interface ScanResult {
  pages: ScannedPage[];
}

export interface DocumentScannerPort {
  scan(options?: { maxPages?: number }): Promise<ScanResult | null>;
}
