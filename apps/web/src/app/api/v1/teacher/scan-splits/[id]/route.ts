import { handleReadScanSplit } from "../../../../../../lib/teacher/scan-batches";
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) { return handleReadScanSplit(request, (await params).id); }
