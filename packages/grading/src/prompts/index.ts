import type { GradingContext } from "@bujhchi/types";

import type { ProviderMessage } from "../types";
import { v1 } from "./v1";

export interface PromptDefinition {
  version: string;
  /** sha256 of the prompt's static content; the gate fails if a committed
   * report's fingerprint no longer matches the active prompt. */
  fingerprint: string;
  buildMessages(ctx: GradingContext): ProviderMessage[];
}

export const PROMPT_REGISTRY: Record<string, PromptDefinition> = {
  [v1.version]: v1,
};

export const ACTIVE_PROMPT_VERSION: string = v1.version;

export function getPrompt(version: string): PromptDefinition {
  // Object.hasOwn guards against inherited keys ("toString", "constructor",
  // "__proto__") resolving to Object.prototype members instead of throwing.
  const definition = Object.hasOwn(PROMPT_REGISTRY, version)
    ? PROMPT_REGISTRY[version]
    : undefined;
  if (!definition) {
    throw new Error(`unknown prompt version: ${version}`);
  }
  return definition;
}

export function listPromptVersions(): string[] {
  return Object.keys(PROMPT_REGISTRY);
}
