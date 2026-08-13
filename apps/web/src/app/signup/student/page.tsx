import Link from "next/link";

import { Logo } from "../../../components/logo";
import { SignupForm } from "../signup-form";

export default function StudentSignupPage() {
  return (
    <div className="page-shell bj-dark">
      <div className="auth-grid">
        <aside className="auth-aside">
          <Logo size={18} />
          <div className="auth-aside-copy">
            <span className="pill">Joining a batch</span>
            <h1 className="serif auth-headline">Create your Bujhchi account.</h1>
            <p className="serif auth-lede">
              Sign up, then join your teacher&apos;s batch with their invite link or join code.
              You&apos;ll see your assignments, results, and feedback in one place.
            </p>
            <ul className="auth-bullets">
              <li>One account for all your teachers and your own self-practice.</li>
              <li>Free for teacher-assigned work — pay only for your own practice papers.</li>
            </ul>
          </div>
          <div className="auth-footnote">Private beta · Bangladesh · CIE + Edexcel</div>
        </aside>

        <main className="auth-main">
          <h2 className="serif auth-title">Create student account</h2>
          <p className="auth-subtitle">
            You&apos;ll join your batch right after.{" "}
            <Link href="/login" className="auth-inline-link">
              Sign in instead →
            </Link>
          </p>
          <SignupForm role="student" />
        </main>
      </div>
    </div>
  );
}
