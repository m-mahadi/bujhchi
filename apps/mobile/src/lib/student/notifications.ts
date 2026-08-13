// The student's own notifications, read directly via RLS ("active users select
// own notifications" / "... update own notification read_at").

import type { ApiResult } from "../api/client";
import { getSupabaseClient } from "../supabase/client";

export interface StudentNotification {
  id: string;
  type: string;
  title: string;
  body: string;
  entity_type: string | null;
  entity_id: string | null;
  read_at: string | null;
  created_at: string;
}

export async function fetchMyNotificationsResult(): Promise<ApiResult<StudentNotification[]>> {
  const client = getSupabaseClient();
  const result = await client
    .from("notifications")
    .select("id, type, title, body, entity_type, entity_id, read_at, created_at")
    .order("created_at", { ascending: false })
    .limit(50);
  if (result.error) {
    return {
      ok: false,
      code: result.error.code ?? "NOTIFICATIONS_LOAD_FAILED",
      message: result.error.message || "Couldn't load notifications. Try again.",
    };
  }
  return { ok: true, data: (result.data ?? []) as StudentNotification[] };
}

export async function fetchMyNotifications(): Promise<StudentNotification[]> {
  const result = await fetchMyNotificationsResult();
  return result.ok ? result.data : [];
}

/** Marks every unread notification read. RLS scopes this to the caller's own rows. */
export async function markAllNotificationsRead(): Promise<void> {
  const client = getSupabaseClient();
  await client
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .is("read_at", null);
}
