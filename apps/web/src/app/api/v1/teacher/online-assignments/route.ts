import { handleCreateOnlineAssignment } from "../../../../../lib/teacher/online-assignments";
export async function POST(request: Request) { return handleCreateOnlineAssignment(request); }
