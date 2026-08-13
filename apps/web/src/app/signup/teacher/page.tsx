import Link from "next/link";

import { Logo } from "../../../components/logo";
import { SignupForm } from "../signup-form";

export default function TeacherSignupPage() {
  return (
    <div className="page-shell">
      <div className="auth-grid">
        <aside className="auth-aside">
          <Logo size={18} />
          <div className="auth-aside-copy">
            <span className="pill">For teachers</span>
            <h1 className="serif auth-headline">Start tracking every batch you teach.</h1>
            <p className="serif auth-lede">
              Create your teacher account, then set up batches and assignments from your home
              workspace.
            </p>
          </div>
          <div className="auth-footnote">Private beta · Bangladesh · CIE + Edexcel</div>
        </aside>

        <main className="auth-main">
          <h2 className="serif auth-title">Create teacher account</h2>
          <p className="auth-subtitle">
            Already registered? <Link href="/login">Sign in →</Link>
          </p>
          <SignupForm role="teacher" />
        </main>
      </div>
    </div>
  );
}
