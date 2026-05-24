declare module "react-native-document-scanner-plugin" {
  const scanner: {
    scanDocument(options?: { maxNumDocuments?: number }): Promise<{ scannedImages?: string[] }>;
  };
  export default scanner;
}
