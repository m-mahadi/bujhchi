import { handleTeacherQuestionBankDetails } from "../../../../../../lib/teacher/question-bank-mobile";

export async function POST(request: Request): Promise<Response> {
  return handleTeacherQuestionBankDetails(request);
}
