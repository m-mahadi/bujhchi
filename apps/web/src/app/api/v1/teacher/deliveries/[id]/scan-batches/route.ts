import { handleCreateScanBatch } from "../../../../../../../lib/teacher/scan-batches";
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) { return handleCreateScanBatch(request, (await params).id); }
