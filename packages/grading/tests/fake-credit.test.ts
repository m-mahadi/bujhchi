import { describe, expect, it } from "vitest";

import { alwaysOkCreditChecker } from "../src";
import { runCreditCheckerContract } from "./contracts/credit-checker-contract";

runCreditCheckerContract("alwaysOkCreditChecker", alwaysOkCreditChecker);

describe("alwaysOkCreditChecker Block 12 behavior", () => {
  it("always returns ok", async () => {
    await expect(alwaysOkCreditChecker("teacher-a", 0)).resolves.toBe("ok");
    await expect(alwaysOkCreditChecker("teacher-a", 10_000)).resolves.toBe("ok");
    await expect(alwaysOkCreditChecker("teacher-b", -1)).resolves.toBe("ok");
  });
});
