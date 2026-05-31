import { Logo } from "./logo";
import { SignOutButton } from "./sign-out-button";

export function TeacherTopBar({ teacherName }: { teacherName: string }) {
  return (
    <header className="app-topbar">
      <div className="app-topbar-start">
        <Logo size={17} />
        <nav className="app-nav" aria-label="Primary">
          <span className="app-nav-active">Batches</span>
          <span className="app-nav-muted">Assignments</span>
          <span className="app-nav-muted">Students</span>
          <span className="app-nav-muted">Library</span>
        </nav>
      </div>
      <div className="app-topbar-end">
        <span className="app-topbar-name">{teacherName}</span>
        <SignOutButton />
      </div>
    </header>
  );
}
