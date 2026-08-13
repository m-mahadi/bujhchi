import { handleSubmitOnlineAnswer } from "../../../../../../lib/teacher/online-assignments";
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) { return handleSubmitOnlineAnswer(request, (await params).id); }
