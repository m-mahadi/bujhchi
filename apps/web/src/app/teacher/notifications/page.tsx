import Link from "next/link";
import { redirect } from "next/navigation";

import { TeacherTopBar } from "../../../components/teacher-top-bar";
import { requireSession } from "../../../lib/auth/require-session";
import styles from "./notifications.module.css";

type NotificationRow = {
  id: string;
  type: string;
  title: string;
  body: string | null;
  entity_type: string | null;
  entity_id: string | null;
  read_at: string | null;
  created_at: string;
};

type Tone = "sage" | "straw" | "ink";

function toneFor(type: string): { tone: Tone; glyph: string } {
  const t = type.toLowerCase();
  if (t.includes("held")) return { tone: "straw", glyph: "!" };
  if (
    t.includes("diagnosis") ||
    t.includes("results") ||
    t.includes("feedback") ||
    t.includes("ready")
  ) {
    return { tone: "sage", glyph: "✓" };
  }
  if (t.includes("join") || t.includes("enroll")) return { tone: "ink", glyph: "+" };
  if (t.includes("renew") || t.includes("plan")) return { tone: "ink", glyph: "↻" };
  if (t.includes("share")) return { tone: "ink", glyph: "↗" };
  return { tone: "ink", glyph: "•" };
}

function relativeTime(iso: string): string {
  const then = new Date(iso).getTime();
  const diff = Date.now() - then;
  const min = Math.round(diff / 60000);
  if (min < 1) return "Just now";
  if (min < 60) return `${min} min ago`;
  const hr = Math.round(min / 60);
  if (hr < 24) return `${hr} hour${hr === 1 ? "" : "s"} ago`;
  const day = Math.round(hr / 24);
  if (day === 1) return "Yesterday";
  if (day < 7) return `${day} days ago`;
  const wk = Math.round(day / 7);
  return `${wk} week${wk === 1 ? "" : "s"} ago`;
}

function hrefFor(n: NotificationRow): string | null {
  if (n.entity_id && n.type.toLowerCase().includes("regrade")) {
    return `/teacher/deliveries/${n.entity_id}/regrade-requests`;
  }
  if ((n.entity_type === "delivery" || n.entity_type === "assignment_delivery") && n.entity_id) {
    const t = n.type.toLowerCase();
    const tail = t.includes("diagnosis") || t.includes("results") ? "diagnosis" : "results";
    return `/teacher/deliveries/${n.entity_id}/${tail}`;
  }
  if (n.entity_type === "batch" && n.entity_id) return `/teacher/batches/${n.entity_id}`;
  if (n.entity_type === "assignment" && n.entity_id) return `/teacher/assignments/${n.entity_id}/review`;
  return null;
}

export default async function TeacherNotificationsPage() {
  const { supabase, session } = await requireSession({ allow: ["teacher", "admin"] });

  const teacher = await supabase
    .from("teachers")
    .select("id, full_name")
    .eq("auth_user_id", session.userId)
    .maybeSingle();

  if (teacher.error || !teacher.data?.id) {
    redirect("/login");
  }

  const { data, error: inboxError } = await supabase
    .from("notifications")
    .select("id, type, title, body, entity_type, entity_id, read_at, created_at")
    .eq("user_id", session.userId)
    .eq("user_type", "teacher")
    .order("created_at", { ascending: false })
    .limit(50);

  const items = (data ?? []) as NotificationRow[];
  const unreadCount = items.filter((n) => !n.read_at).length;

  return (
    <div className="page-shell teacher-shell">
      <TeacherTopBar teacherName={teacher.data.full_name} active="notifications" />

      <main className="app-content teacher-page teacher-page--wide">
        <div className={styles.page}>
          <header className={`teacher-page-header ${styles.header}`}>
            <div className="teacher-page-header-copy">
              <div className="teacher-page-kicker">Notifications</div>
              <h1 className="serif teacher-page-title">Inbox</h1>
              <p className="teacher-page-subtitle">
                Follow results, held batches, joins, and class updates from one calm queue.
              </p>
              <div className={styles.summaryRow}>
                <span className={styles.summaryChip}>
                  All <span className={styles.summaryMono}>{items.length}</span>
                </span>
                <span className={styles.summaryChip}>
                  Unread <span className={styles.summaryMono}>{unreadCount}</span>
                </span>
              </div>
            </div>
            <div className="teacher-page-actions">
              <Link href="/teacher/assignments" className="btn btn-primary">
                Open assignments
              </Link>
            </div>
          </header>

          <section className={`section-card notif-list ${styles.listCard}`}>
              {inboxError ? (
                <div className="teacher-empty notif-empty">
                  <div className="serif teacher-empty-title">Notifications could not load.</div>
                  <div className="teacher-empty-copy">
                    Refresh this page before assuming the inbox is empty.
                  </div>
                  <Link href="/teacher/notifications" className="btn btn-primary">
                    Try again
                  </Link>
                </div>
              ) : items.length === 0 ? (
                <div className="empty-state notif-empty">
                  You're all caught up. New results, held batches, join requests, and class
                  updates will appear here.
                </div>
              ) : (
                items.map((n) => {
                  const { tone, glyph } = toneFor(n.type);
                  const href = hrefFor(n);
                  const inner = (
                    <>
                      <div className={`notif-icon notif-icon-${tone} ${styles.icon}`} aria-hidden="true">
                        {glyph}
                      </div>
                      <div className="notif-copy">
                        <div className="notif-head">
                          <span className={`notif-item-title${n.read_at ? "" : " notif-unread"}`}>
                            {n.title}
                          </span>
                          {n.read_at ? null : <span className="notif-dot" aria-hidden="true" />}
                        </div>
                        {n.body ? <span className="notif-body">{n.body}</span> : null}
                      </div>
                      <div className="notif-meta">
                        <span className="notif-when">{relativeTime(n.created_at)}</span>
                        {href ? <span className="notif-open">Open →</span> : null}
                      </div>
                    </>
                  );
                  return href ? (
                    <Link key={n.id} href={href} className={`notif-row notif-row-link ${styles.row}`}>
                      {inner}
                    </Link>
                  ) : (
                    <div key={n.id} className={`notif-row ${styles.row}`}>
                      {inner}
                    </div>
                  );
                })
              )}
          </section>
        </div>
      </main>
    </div>
  );
}
