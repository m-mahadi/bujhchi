import { randomInt } from "node:crypto";

import { JOIN_CODE_PATTERN } from "@bujhchi/contracts";

const JOIN_CODE_ALPHABET = "BCDFGHJKMNPQRSTVWXYZ23456789";

export function generateJoinCode(): string {
  let code = "";

  while (code.length < 10) {
    code += JOIN_CODE_ALPHABET.charAt(randomInt(0, JOIN_CODE_ALPHABET.length));
  }

  return code;
}

export function isValidJoinCode(value: string): boolean {
  return JOIN_CODE_PATTERN.test(value);
}
