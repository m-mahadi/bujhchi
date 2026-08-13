// Temporary diagnostic: which Gemini model ids respond on this Vertex project?
import { GoogleAuth } from "google-auth-library";

const PROJECT = process.env.VERTEX_PROJECT_ID ?? "bujhchi";
const MODELS = [
  "gemini-2.5-flash-lite",
  "gemini-3.1-flash-lite",
  "gemini-3.1-pro-preview",
  "gemini-3.5-flash",
  "gemini-3.5-flash-preview",
  "gemini-3.5-flash-lite",
];
const LOCATIONS = ["us-central1", "global"];

const auth = new GoogleAuth({ scopes: "https://www.googleapis.com/auth/cloud-platform" });
const token = await auth.getAccessToken();

for (const location of LOCATIONS) {
  const host = location === "global" ? "aiplatform.googleapis.com" : `${location}-aiplatform.googleapis.com`;
  for (const model of MODELS) {
    const url = `https://${host}/v1/projects/${PROJECT}/locations/${location}/publishers/google/models/${model}:generateContent`;
    const started = Date.now();
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: "Reply with the single word: ok" }] }],
          generationConfig: { maxOutputTokens: 2048, temperature: 0 },
        }),
        signal: AbortSignal.timeout(45_000),
      });
      const body = await res.text();
      if (res.ok) {
        const parsed = JSON.parse(body);
        const text = (parsed.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? "").join("").trim();
        console.log(`${location} ${model}: OK (${Date.now() - started}ms) text=${JSON.stringify(text.slice(0, 40))}`);
      } else {
        let msg = body.slice(0, 160).replace(/\s+/g, " ");
        console.log(`${location} ${model}: HTTP ${res.status} (${Date.now() - started}ms) ${msg}`);
      }
    } catch (err) {
      console.log(`${location} ${model}: ERROR ${err.name}: ${String(err.message).slice(0, 120)}`);
    }
  }
}
