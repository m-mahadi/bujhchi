import Link from "next/link";

import { Logo } from "../components/logo";

// Rendered with HTTP 403 whenever a page calls `forbidden()` (Block 29 uses it
// when a teacher opens a delivery they do not own).
export default function Forbidden() {
  return (
    <div className="page-shell">
      <main className="forbidden-main">
        <Logo size={20} />
        <h1 className="serif forbidden-title">You don&apos;t have access to this page</h1>
        <p className="forbidden-copy">
          This delivery belongs to another teacher. Check that you opened the right link, or return
          to your home.
        </p>
        <Link className="auth-inline-link" href="/teacher/home">
          Back to home
        </Link>
      </main>
    </div>
  );
}
