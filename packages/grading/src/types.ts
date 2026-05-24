export interface ProviderTextPart {
  text: string;
}

export interface ProviderImagePart {
  inlineData: {
    mimeType: "image/jpeg" | "image/png";
    data: string;
  };
}

export type ProviderPart = ProviderTextPart | ProviderImagePart;

export interface ProviderMessage {
  role: "system" | "user";
  parts: ProviderPart[];
}
