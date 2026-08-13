import type { GradingContext } from "@bujhchi/types";

import { getPrompt } from "./prompts/index";
import type { ProviderMessage } from "./types";

export function buildGradingPrompt(ctx: GradingContext): ProviderMessage[] {
  return getPrompt(ctx.prompt_version).buildMessages(ctx);
}
