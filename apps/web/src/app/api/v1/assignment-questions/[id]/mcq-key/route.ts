import { handleReplaceMcqKey } from "../../../../../../lib/teacher/mcq-grading";
export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) { return handleReplaceMcqKey(request, (await params).id); }
