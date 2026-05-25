import type {
  GradeResult,
  GradingContext,
  OutcomeType,
  SubpartResult,
} from "@bujhchi/types";

export function parseModelResponse(
  text: string,
  ctx: Pick<GradingContext, "question_max_marks">,
): GradeResult {
  const parsed = parseGradeResultText(text);
  const maxMarks = nonNegativeIntegerField(parsed.max_marks, "max_marks");
  if (maxMarks !== ctx.question_max_marks) {
    throw new Error(
      `Expected max_marks ${ctx.question_max_marks}, got ${maxMarks}.`,
    );
  }
  const marksAwarded = integerInRange(
    parsed.marks_awarded,
    "marks_awarded",
    0,
    maxMarks,
  );
  const subpartBreakdown = subpartBreakdownField(parsed.subpart_breakdown);
  validateSubpartTotals(subpartBreakdown, marksAwarded, maxMarks);

  return {
    outcome_type: parseOutcome(parsed.outcome_type),
    marks_awarded: marksAwarded,
    max_marks: maxMarks,
    feedback_student: stringField(parsed.feedback_student, "feedback_student"),
    feedback_teacher: stringField(parsed.feedback_teacher, "feedback_teacher"),
    tags: stringArrayField(parsed.tags, "tags"),
    subpart_breakdown: subpartBreakdown,
    raw_model_output: rawModelOutputField(
      requiredField(parsed, "raw_model_output"),
    ),
    confidence_score: numberInRange(
      parsed.confidence_score,
      "confidence_score",
      0,
      1,
    ),
  };
}

export function stripJsonFence(text: string): string {
  const trimmed = text.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  if (fenced?.[1]) {
    return fenced[1].trim();
  }

  const extracted = extractFirstJsonObject(trimmed);
  return extracted ?? trimmed;
}

function parseGradeResultText(text: string): Record<string, unknown> {
  const normalized = stripJsonFence(text);
  let parsed: unknown;

  try {
    parsed = JSON.parse(normalized);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(
      `Model returned malformed GradeResult JSON: ${message}\nRaw response first 2000 chars:\n${normalized.slice(
        0,
        2000,
      )}`,
    );
  }

  return objectField(parsed, "GradeResult");
}

function parseOutcome(value: unknown): OutcomeType {
  if (
    value === "graded" ||
    value === "blank" ||
    value === "input_unreadable" ||
    value === "system_failure"
  ) {
    return value;
  }

  throw new Error(`Invalid outcome_type: ${String(value)}`);
}

function requiredField(
  source: Record<string, unknown>,
  name: string,
): unknown {
  if (!Object.hasOwn(source, name)) {
    throw new Error(`Missing required field ${name}.`);
  }

  return source[name];
}

function integerField(value: unknown, name: string): number {
  if (typeof value !== "number" || !Number.isInteger(value)) {
    throw new Error(`Expected integer ${name}.`);
  }

  return value;
}

function nonNegativeIntegerField(value: unknown, name: string): number {
  const numberValue = integerField(value, name);
  if (numberValue < 0) {
    throw new Error(`Expected ${name} to be non-negative.`);
  }

  return numberValue;
}

function integerInRange(
  value: unknown,
  name: string,
  min: number,
  max: number,
): number {
  const numberValue = integerField(value, name);
  if (numberValue < min || numberValue > max) {
    throw new Error(`Expected ${name} to be between ${min} and ${max}.`);
  }

  return numberValue;
}

function numberInRange(
  value: unknown,
  name: string,
  min: number,
  max: number,
): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error(`Expected numeric ${name}.`);
  }

  if (value < min || value > max) {
    throw new Error(`Expected ${name} to be between ${min} and ${max}.`);
  }

  return value;
}

function stringField(value: unknown, name: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`Expected non-empty string ${name}.`);
  }

  return value;
}

function stringArrayField(value: unknown, name: string): string[] {
  if (!Array.isArray(value)) {
    throw new Error(`Expected string array ${name}.`);
  }

  return value.map((item, index) => {
    if (typeof item !== "string" || item.trim().length === 0) {
      throw new Error(`Expected non-empty string ${name}[${index}].`);
    }

    return item.trim();
  });
}

function subpartBreakdownField(value: unknown): SubpartResult[] {
  if (!Array.isArray(value)) {
    throw new Error("Expected array subpart_breakdown.");
  }

  return value.map((item, index) => {
    const subpart = objectField(item, `subpart_breakdown[${index}]`);
    const marksAwarded = nonNegativeIntegerField(
      subpart.marks_awarded,
      `subpart_breakdown[${index}].marks_awarded`,
    );
    const maxMarks = Object.hasOwn(subpart, "max_marks")
      ? nonNegativeIntegerField(
          subpart.max_marks,
          `subpart_breakdown[${index}].max_marks`,
        )
      : Math.max(1, marksAwarded);
    if (marksAwarded > maxMarks) {
      throw new Error(
        `Expected subpart_breakdown[${index}].marks_awarded to be between 0 and ${maxMarks}.`,
      );
    }

    return {
      label: stringField(
        subpart.label,
        `subpart_breakdown[${index}].label`,
      ),
      marks_awarded: marksAwarded,
      max_marks: maxMarks,
      comment: stringField(
        subpart.comment,
        `subpart_breakdown[${index}].comment`,
      ),
    };
  });
}

function validateSubpartTotals(
  subparts: SubpartResult[],
  marksAwarded: number,
  maxMarks: number,
): void {
  if (subparts.length === 0) {
    return;
  }

  const totalSubpartMarks = subparts.reduce(
    (total, subpart) => total + subpart.marks_awarded,
    0,
  );
  if (totalSubpartMarks !== marksAwarded) {
    throw new Error(
      `Expected subpart marks total ${totalSubpartMarks} to equal marks_awarded ${marksAwarded}.`,
    );
  }

  const totalSubpartMaxMarks = subparts.reduce(
    (total, subpart) => total + subpart.max_marks,
    0,
  );
  if (totalSubpartMaxMarks < marksAwarded || maxMarks < marksAwarded) {
    throw new Error(
      `Expected subpart max_marks total ${totalSubpartMaxMarks} and max_marks ${maxMarks} to cover marks_awarded ${marksAwarded}.`,
    );
  }
}

function rawModelOutputField(value: unknown): Record<string, unknown> {
  const raw = objectField(value, "raw_model_output");
  if (typeof raw.transcription !== "string") {
    throw new Error("Expected string raw_model_output.transcription.");
  }

  if (typeof raw.confidence_notes !== "string") {
    throw new Error("Expected string raw_model_output.confidence_notes.");
  }

  return raw;
}

function objectField(value: unknown, name: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`Expected object ${name}.`);
  }

  return value as Record<string, unknown>;
}

function extractFirstJsonObject(text: string): string | undefined {
  const start = text.indexOf("{");
  if (start === -1) return undefined;

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let index = start; index < text.length; index += 1) {
    const char = text[index];

    if (escaped) {
      escaped = false;
      continue;
    }

    if (char === "\\") {
      escaped = true;
      continue;
    }

    if (char === '"') {
      inString = !inString;
      continue;
    }

    if (inString) {
      continue;
    }

    if (char === "{") {
      depth += 1;
      continue;
    }

    if (char === "}") {
      depth -= 1;
      if (depth === 0) {
        return text.slice(start, index + 1);
      }
    }
  }

  return undefined;
}
