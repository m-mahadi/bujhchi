import Link from "next/link";

import { Logo } from "../../components/logo";
import { ForgotPasswordForm } from "./forgot-password-form";

export default function ForgotPasswordPage() {
  return (
    <div className="page-shell auth-main forgot-password-main">
      <Logo size={18} />
      <h1 className="serif" style={{ fontSize: 28, fontWeight: 400, marginBottom: 8 }}>
        Reset your password
      </h1>
      <p style={{ fontSize: 14, color: "var(--ink-2)", marginBottom: 28, lineHeight: 1.55 }}>
        Enter the email on your account. We will send a reset link if it exists — we never reveal
        whether an address is registered.
      </p>
      <ForgotPasswordForm />
      <p style={{ fontSize: 13, color: "var(--ink-3)", marginTop: 24 }}>
        Remembered it? <Link href="/login">Sign in</Link>
      </p>
    </div>
  );
}
