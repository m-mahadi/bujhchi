import { handleTeacherQuestionBankCreateAssignment } from "../../../../../../lib/teacher/question-bank-mobile";

export async function POST(request: Request): Promise<Response> {
  return handleTeacherQuestionBankCreateAssignment(request);
}
