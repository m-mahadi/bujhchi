import { GoogleAuth } from "google-auth-library";
import { config } from "../config.js";

const cloudPlatformScope = "https://www.googleapis.com/auth/cloud-platform";

export async function googleApiHeaders(): Promise<Record<string, string>> {
  if (config.vertexApiKey) {
    return { "x-goog-api-key": config.vertexApiKey };
  }

  const accessToken = await getGoogleAccessToken();
  return { Authorization: `Bearer ${accessToken}` };
}

async function getGoogleAccessToken(): Promise<string> {
  if (config.vertexAccessToken) return config.vertexAccessToken;

  const auth = new GoogleAuth({ scopes: cloudPlatformScope });
  const token = await auth.getAccessToken();
  if (!token) {
    throw new Error(
      "No Google access token available. Run `gcloud auth application-default login`, set GOOGLE_APPLICATION_CREDENTIALS, set VERTEX_ACCESS_TOKEN, or set VERTEX_API_KEY."
    );
  }
  return token;
}
