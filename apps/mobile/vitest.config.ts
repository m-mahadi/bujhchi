import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const mobileRoot = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      "react-native": path.join(mobileRoot, "tests/mocks/react-native.ts"),
      "expo-secure-store": path.join(mobileRoot, "tests/mocks/expo-secure-store.ts")
    }
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    setupFiles: [path.join(mobileRoot, "tests/setup.ts")]
  }
});
