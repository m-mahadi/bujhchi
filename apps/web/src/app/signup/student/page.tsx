import Link from "next/link";

import { Logo } from "../../../components/logo";
import { SignupForm } from "../signup-form";

export default function StudentSignupPage() {
  return (
    <div className="page-shell bj-dark">
      <main className="auth-main signup-student-main">
        <Logo size={18} />
        <span className="pill">For students</span>
        <h1 className="serif auth-title">Create your student account</h1>
        <p className="auth-subtitle">
          Join a batch with your teacher&apos;s invite link or code after signup.{" "}
          <Link href="/login">Sign in instead →</Link>
        </p>
        <SignupForm role="student" />
      </main>
    </div>
  );
}
