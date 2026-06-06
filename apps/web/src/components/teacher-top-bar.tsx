import Link from "next/link";

import { Logo } from "./logo";
import { SignOutButton } from "./sign-out-button";

function initials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return (parts[0]![0]! + parts[parts.length - 1]![0]!).toUpperCase();
}

export function TeacherTopBar({
  teacherName,
  active = "home",
}: {
  teacherName: string;
  active?: "home" | "assignments" | "new" | "notifications" | "settings";
}) {
  return (
    <header className="app-topbar">
      <div className="app-topbar-start">
        <Link href="/teacher/home" className="topbar-logo-link" aria-label="Bujhchi home">
          <Logo size={17} />
        </Link>
        <nav className="app-nav" aria-label="Primary">
          <Link
            href="/teacher/home"
            className={`app-nav-link ${active === "home" ? "app-nav-active" : "app-nav-muted"}`}
          >
            Home
          </Link>
          <Link
            href="/teacher/assignments"
            className={`app-nav-link ${active === "assignments" ? "app-nav-active" : "app-nav-muted"}`}
          >
            Assignments
          </Link>
          <Link
            href="/teacher/assignments/new"
            className={`app-nav-link ${active === "new" ? "app-nav-active" : "app-nav-muted"}`}
          >
            New assignment
          </Link>
        </nav>
      </div>
      <div className="app-topbar-end">
        <Link
          href="/teacher/notifications"
          className={`topbar-icon-link ${active === "notifications" ? "topbar-icon-active" : ""}`}
          aria-label="Notifications"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path
              d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M13.7 21a2 2 0 0 1-3.4 0"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </Link>
        <Link href="/teacher/billing" className="topbar-account" aria-label="Settings and account">
          <span className="topbar-avatar" aria-hidden="true">
            {initials(teacherName)}
          </span>
          <span className="app-topbar-name">{teacherName}</span>
        </Link>
        <SignOutButton />
      </div>
    </header>
  );
}
