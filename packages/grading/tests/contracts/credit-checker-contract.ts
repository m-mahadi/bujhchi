import type { CreditChecker, CreditCheckResult } from "@bujhchi/types";
import { describe, expect, it } from "vitest";

const validResults: CreditCheckResult[] = [
  "ok",
  "inactive_plan",
  "insufficient",
];

export interface CreditCheckerContractOptions {
  teacherId?: string;
  requiredCredits?: number;
  expectedResult?: CreditCheckResult;
  boundaryTeacherId?: string;
  insufficientCase?: {
    teacherId: string;
    requiredCredits: number;
    expectedResult?: CreditCheckResult;
  };
}

export function runCreditCheckerContract(
  name: string,
  creditChecker: CreditChecker,
  options: CreditCheckerContractOptions = {},
): void {
  const teacherId = options.teacherId ?? "teacher-1";
  const requiredCredits = options.requiredCredits ?? 10;
  const expectedResult = options.expectedResult ?? "ok";
  const boundaryTeacherId = options.boundaryTeacherId ?? teacherId;

  describe(`${name} CreditChecker contract`, () => {
    it("returns the expected result for the configured teacher state", async () => {
      const result = await creditChecker(teacherId, requiredCredits);

      expect(validResults).toContain(result);
      expect(result).toBe(expectedResult);
    });

    it("is deterministic for the same input", async () => {
      await expect(creditChecker(teacherId, requiredCredits)).resolves.toBe(
        await creditChecker(teacherId, requiredCredits),
      );
    });

    it("does not reject for boundary request sizes", async () => {
      expect(validResults).toContain(await creditChecker(boundaryTeacherId, 0));
      expect(validResults).toContain(
        await creditChecker(boundaryTeacherId, Number.MAX_SAFE_INTEGER),
      );
    });

    if (options.insufficientCase) {
      it("returns the expected result for the configured insufficient case", async () => {
        const result = await creditChecker(
          options.insufficientCase!.teacherId,
          options.insufficientCase!.requiredCredits,
        );

        expect(validResults).toContain(result);
        expect(result).toBe(options.insufficientCase!.expectedResult ?? "insufficient");
      });
    }
  });
}
