import { handleDeleteRubricItem, handleUpdateRubricItem } from "../../../../../../../lib/teacher/manual-grading";

type Params = { params: Promise<{ itemId: string }> };
export async function PATCH(request: Request, { params }: Params) { return handleUpdateRubricItem(request, (await params).itemId); }
export async function DELETE(request: Request, { params }: Params) { return handleDeleteRubricItem(request, (await params).itemId); }

