import type { GradingContext } from "@bujhchi/types";

import type { ProviderMessage } from "../types";
import { v1 } from "./v1";
import { v2 } from "./v2";
import { v3 } from "./v3";
import { v4 } from "./v4";

export interface PromptDefinition {
  version: string;
  /** sha256 of the prompt's static content; the gate fails if a committed
   * report's fingerprint no longer matches the active prompt. */
  fingerprint: string;
  buildMessages(ctx: GradingContext): ProviderMessage[];
}

export const PROMPT_REGISTRY: Record<string, PromptDefinition> = {
  [v1.version]: v1,
  [v2.version]: v2,
  [v3.version]: v3,
  [v4.version]: v4,
};

// v3-teaching-feedback (Monir, 2026-06-10): feedback must teach the student
// how each mark was lost and how to avoid it, not just report verdicts.
// Marking rules are byte-identical to v2-general-mechanics.
// v4-ace-coach keeps the same marking rules but tightens the student-facing
// teacher voice: what went well, what the examiner wanted, what you wrote,
// the exact scoring move, and one transferable "Next time:" technique.
// v5-show-the-fix (Monir, 2026-07-05): students who believed their answer was
// right could not tell WHY it was wrong. feedback_student now leads with
// "Where it went wrong:" (the exact wrong step) and "How to solve it:" (the
// real 2-5 step solution path), with praise capped at one clause. Marking
// rules are byte-identical to v4-ace-coach.
export const ACTIVE_PROMPT_VERSION: string = v4.version;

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
