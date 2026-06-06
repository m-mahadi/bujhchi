import Link from "next/link";

import { Logo } from "./logo";
import { SignOutButton } from "./sign-out-button";

export function TeacherTopBar({ teacherName }: { teacherName: string }) {
  return (
    <header className="app-topbar">
      <div className="app-topbar-start">
        <Link href="/teacher/home" className="topbar-logo-link" aria-label="Bujhchi home">
          <Logo size={17} />
        </Link>
        <nav className="app-nav" aria-label="Primary">
          <Link href="/teacher/home" className="app-nav-link app-nav-active">
            Home
          </Link>
          <Link href="/teacher/assignments/new" className="app-nav-link app-nav-muted">
            New assignment
          </Link>
        </nav>
      </div>
      <div className="app-topbar-end">
        <span className="app-topbar-name">{teacherName}</span>
        <SignOutButton />
      </div>
    </header>
  );
}
