import { z } from "zod";

const uuid = z.string().uuid();
const label = z.string().trim().min(1).max(500);

export const rubricMarkRequestSchema = z
  .object({
    rubric_item_id: uuid.optional(),
    applied: z.boolean().optional(),
    point_adjustment: z.number().int().optional(),
    teacher_comment: z.string().max(4000).optional(),
  })
  .refine(
    (v) =>
      v.teacher_comment !== undefined ||
      v.point_adjustment !== undefined ||
      Boolean(v.rubric_item_id && v.applied !== undefined),
    { message: "Provide a complete rubric toggle, point adjustment, or comment" },
  )
  .refine((v) => (v.rubric_item_id === undefined) === (v.applied === undefined), {
    message: "rubric_item_id and applied must be provided together",
  })
  .refine(
    (v) =>
      v.teacher_comment === undefined ||
      (v.rubric_item_id === undefined && v.point_adjustment === undefined),
    { message: "teacher_comment must be saved separately" },
  );

export const rubricItemRequestSchema = z.object({ label, points: z.number().int() });

const coordinate = z.number().min(0).max(1);
const annotationBase = z.object({ id: z.string().uuid(), page: z.number().int().min(0).max(99) });
export const answerAnnotationSchema = z.discriminatedUnion("type", [
  annotationBase.extend({ type: z.literal("text"), x: coordinate, y: coordinate, text: z.string().trim().min(1).max(500) }),
  annotationBase.extend({
    type: z.literal("pen"),
    points: z.array(z.object({ x: coordinate, y: coordinate })).min(2).max(2000),
  }),
]);
export const answerAnnotationsRequestSchema = z.object({ annotations: z.array(answerAnnotationSchema).max(200) });
export type AnswerAnnotation = z.infer<typeof answerAnnotationSchema>;
const mcqChoice = z.enum(["A", "B", "C", "D", "E"]);
export const mcqKeyRequestSchema = z.object({ key: z.array(z.object({ item_number: z.number().int().positive(), correct_choice: mcqChoice, points: z.number().int().positive() })).min(1).max(100) }).refine((value) => new Set(value.key.map((item) => item.item_number)).size === value.key.length, { message: "item numbers must be unique" });
export const mcqGradeRequestSchema = z.object({ responses: z.array(z.object({ item_number: z.number().int().positive(), selected_choice: mcqChoice.nullable() })).max(100) }).refine((value) => new Set(value.responses.map((item) => item.item_number)).size === value.responses.length, { message: "item numbers must be unique" });
const onlineQuestionSchema = z.discriminatedUnion("response_type", [
  z.object({ response_type: z.literal("mcq"), question_text: z.string().trim().min(1).max(10000), max_marks: z.number().int().positive(), options: z.array(z.string().trim().min(1).max(500)).min(2).max(5), correct_choice: mcqChoice }),
  z.object({ response_type: z.literal("free_response"), question_text: z.string().trim().min(1).max(10000), max_marks: z.number().int().positive() }),
]);
export const onlineAssignmentRequestSchema = z.object({ title: z.string().trim().min(1).max(200), subject: z.string().trim().max(200).default(""), questions: z.array(onlineQuestionSchema).min(1).max(100) }).refine((value) => value.questions.every((question) => question.response_type !== "mcq" || question.correct_choice.charCodeAt(0) - 65 < question.options.length), { message: "correct choice must reference an option" });
export const onlineAnswerRequestSchema = z.union([z.object({ selected_choice: mcqChoice }), z.object({ text: z.string().trim().min(1).max(10000) })]);

export function parseRubricMarkRequest(input: unknown) {
  return rubricMarkRequestSchema.safeParse(input);
}
export function parseRubricItemRequest(input: unknown) {
  return rubricItemRequestSchema.safeParse(input);
}
export function parseAnswerAnnotationsRequest(input: unknown) {
  return answerAnnotationsRequestSchema.safeParse(input);
}
export function parseMcqKeyRequest(input: unknown) { return mcqKeyRequestSchema.safeParse(input); }
export function parseMcqGradeRequest(input: unknown) { return mcqGradeRequestSchema.safeParse(input); }
export function parseOnlineAssignmentRequest(input: unknown) { return onlineAssignmentRequestSchema.safeParse(input); }
export function parseOnlineAnswerRequest(input: unknown) { return onlineAnswerRequestSchema.safeParse(input); }
