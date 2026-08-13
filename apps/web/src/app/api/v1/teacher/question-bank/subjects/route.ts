import { handleTeacherQuestionBankSubjects } from "../../../../../../lib/teacher/question-bank-mobile";

export async function GET(request: Request): Promise<Response> {
  return handleTeacherQuestionBankSubjects(request);
}
