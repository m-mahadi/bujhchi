import { handleGradeMcq } from "../../../../../../lib/teacher/mcq-grading";
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) { return handleGradeMcq(request, (await params).id); }
