import Link from "next/link";

import { Logo } from "../../components/logo";
import { safeAppPath } from "../../lib/auth/redirect";
import { LoginForm } from "./login-form";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const params = await searchParams;
  const nextPath = safeAppPath(params.next) ?? undefined;

  return (
    <div className="page-shell">
      <div className="auth-grid">
        <aside className="auth-aside">
          <Logo size={18} />
          <div className="auth-aside-copy">
            <span className="pill">For teachers and students</span>
            <h1 className="serif auth-headline">
              See exactly which student is weak in what — across every batch you teach.
            </h1>
            <p className="serif auth-lede">
              Bujhchi grades handwritten assignments against the mark scheme, then turns the
              results into durable tracking you would never have time to maintain by hand.
            </p>
          </div>
          <div className="auth-footnote">Private beta · Bangladesh · CIE + Edexcel</div>
        </aside>

        <main className="auth-main">
          <h2 className="serif auth-title">Sign in</h2>
          <p className="auth-subtitle">
            New here?{" "}
            <Link href="/signup/teacher" className="auth-inline-link">
              Create a teacher account →
            </Link>
          </p>
          <LoginForm nextPath={nextPath} />
          <p className="auth-secondary">
            Student?{" "}
            <Link href="/signup/student">Create a student account</Link> or use the mobile app for
            assignments after you join a batch.
          </p>
        </main>
      </div>
    </div>
  );
}
