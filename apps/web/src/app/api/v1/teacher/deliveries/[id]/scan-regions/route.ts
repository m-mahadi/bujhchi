import { handleReplaceScanRegions } from "../../../../../../../lib/teacher/scan-batches";
export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) { return handleReplaceScanRegions(request, (await params).id); }
