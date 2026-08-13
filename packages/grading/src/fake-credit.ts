import type { CreditChecker } from "@bujhchi/types";

export const alwaysOkCreditChecker: CreditChecker = async () => "ok";
