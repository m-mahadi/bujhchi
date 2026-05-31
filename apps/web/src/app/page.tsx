import { redirect } from "next/navigation";

import { requireSession } from "../lib/auth/require-session";
import { homePathForRole } from "../lib/auth/role";

export default async function RootPage() {
  const { session } = await requireSession();
  redirect(homePathForRole(session.role));
}
