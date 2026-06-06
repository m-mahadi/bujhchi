// DEV-ONLY visual preview of the Notifications inbox. Safe to delete.
import Link from "next/link";

import { TeacherTopBar } from "../../../components/teacher-top-bar";

const items = [
  { id: "1", tone: "sage", glyph: "◇", title: "Mechanics — Forces & Motion is ready", body: "AS Physics · Sat 4 PM · 31 of 38 submitted", when: "2 hours ago", unread: true, link: true },
  { id: "2", tone: "straw", glyph: "!", title: "A2 Physics · Capacitance is held", body: "Needs 42 more checks to release results to 21 students", when: "5 hours ago", unread: true, link: true },
  { id: "3", tone: "ink", glyph: "+", title: "3 students requested to join AS Physics", body: "Sajid Hossain, Tania Pervin, Mehedi Rahman", when: "Yesterday", unread: true, link: true },
  { id: "4", tone: "sage", glyph: "◇", title: "Thermal Physics — Heat Transfer ready", body: "O-Level Physics · 39 of 41 submitted", when: "Yesterday", unread: false, link: true },
  { id: "5", tone: "ink", glyph: "↻", title: "Plan renews in 19 days", body: "৳ 2,000 will be charged on 20 Jun via bKash", when: "2 days ago", unread: false, link: false },
  { id: "6", tone: "ink", glyph: "↗", title: "Nadia Hossain shared a self-practice result", body: "CIE 9702/22 · Oct/Nov 2023 · 42/60", when: "3 days ago", unread: false, link: true },
];

export default function PreviewNotificationsPage() {
  const unread = items.filter((n) => n.unread).length;
  return (
    <div className="page-shell">
      <TeacherTopBar teacherName="Tahmid Hasan" active="notifications" />
      <main className="app-content notif-layout">
        <aside className="notif-aside">
          <div className="section-kicker">Notifications</div>
          <h1 className="serif notif-title">Inbox</h1>
          <div className="notif-filters">
            <div className="notif-filter notif-filter-on">
              <span>All</span>
              <span className="bj-mono notif-filter-count">{items.length}</span>
            </div>
            <div className="notif-filter">
              <span>Unread</span>
              <span className="bj-mono notif-filter-count">{unread}</span>
            </div>
          </div>
        </aside>

        <section className="notif-list section-card">
          {items.map((n) => (
            <Link key={n.id} href="#" className="notif-row notif-row-link">
              <div className={`notif-icon notif-icon-${n.tone}`} aria-hidden="true">{n.glyph}</div>
              <div className="notif-copy">
                <div className="notif-head">
                  <span className={`notif-item-title${n.unread ? " notif-unread" : ""}`}>{n.title}</span>
                  {n.unread ? <span className="notif-dot" aria-hidden="true" /> : null}
                </div>
                <span className="notif-body">{n.body}</span>
              </div>
              <div className="notif-meta">
                <span className="notif-when">{n.when}</span>
                {n.link ? <span className="notif-open">Open →</span> : null}
              </div>
            </Link>
          ))}
        </section>
      </main>
    </div>
  );
}
