import path from "node:path";
import { fileURLToPath } from "node:url";

const appRoot = path.dirname(fileURLToPath(import.meta.url));
const workspaceRoot = path.resolve(appRoot, "../..");

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Enables the `forbidden()` / `unauthorized()` navigation helpers and their
  // boundary files (Block 29 uses `forbidden()` for the 403 ownership guard).
  experimental: {
    authInterrupts: true,
  },
  outputFileTracingRoot: workspaceRoot,
  outputFileTracingIncludes: {
    "/api/v1/teacher/question-bank/export": [
      "../../node_modules/@expo-google-fonts/noto-serif-bengali/400Regular/*.ttf",
      "../../node_modules/@expo-google-fonts/noto-serif-bengali/700Bold/*.ttf",
    ],
  },
  turbopack: {
    root: workspaceRoot,
  },
};

export default nextConfig;
