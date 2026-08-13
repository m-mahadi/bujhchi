import Link from "next/link";
import { redirect } from "next/navigation";

import { Logo } from "../components/logo";
import { createSupabaseServerClient } from "../lib/supabase/server";
import { homePathForRole, resolveAppRole } from "../lib/auth/role";

export default async function RootPage() {
  const supabase = await createSupabaseServerClient();
  const session = await resolveAppRole(supabase);

  if (session) {
    redirect(homePathForRole(session.role));
  }

  return (
    <div className="page-shell landing">
      <header className="landing-nav">
        <Logo size={20} />
        <nav className="landing-nav-links">
          <Link href="/download" className="landing-nav-link">Download app</Link>
          <Link href="/login" className="landing-nav-link">Log in</Link>
          <Link href="/signup/teacher" className="btn btn-primary landing-nav-cta">Sign up</Link>
        </nav>
      </header>
      <main className="landing-main">
        <section className="landing-hero">
          <span className="pill landing-reveal landing-delay-0">Private beta, Bangladesh, CIE + Edexcel</span>
          <h1 className="serif landing-headline landing-reveal landing-delay-1">See exactly which student is weak in what, across every batch you teach.</h1>
          <p className="serif landing-lede landing-reveal landing-delay-2">Upload a class&apos;s handwritten papers, grade one question at a time with a reusable mark-scheme rubric, then see what to reteach.</p>
          <div className="landing-cta-row landing-reveal landing-delay-3">
            <Link href="/signup/teacher" className="btn btn-primary">Create a teacher account</Link>
            <Link href="/download" className="btn btn-ghost">Download the student app</Link>
          </div>
          <p className="landing-cta-note landing-reveal landing-delay-4">Already teaching with us? <Link href="/login" className="auth-inline-link">Log in</Link></p>
        </section>
        <section className="landing-how landing-reveal landing-delay-5">
          <h2 className="landing-section-title">How it works</h2>
          <ol className="landing-steps">
            <li className="landing-step">
              <span className="landing-step-num">1</span>
              <div>
                <h3 className="landing-step-title">Assign</h3>
                <p className="landing-step-body">Pick questions and a mark scheme, then deliver the assignment to a whole batch in a couple of taps.</p>
              </div>
            </li>
            <li className="landing-step">
              <span className="landing-step-num">2</span>
              <div>
                <h3 className="landing-step-title">Students answer</h3>
                <p className="landing-step-body">Students photograph their handwritten work in the mobile app and submit before the deadline.</p>
              </div>
            </li>
            <li className="landing-step">
              <span className="landing-step-num">3</span>
              <div>
                <h3 className="landing-step-title">Grade fast, then diagnose</h3>
                <p className="landing-step-body">Apply the same rubric across the class with keyboard shortcuts, publish feedback, and see exactly where the batch lost marks. AI help is optional.</p>
              </div>
            </li>
          </ol>
        </section>
        <section className="landing-get landing-reveal landing-delay-6" aria-labelledby="landing-get-title">
          <div className="landing-get-copy">
            <h2 id="landing-get-title" className="serif landing-get-title">A class diagnosis you can act on before the next lesson.</h2>
          </div>
          <div className="landing-get-list" aria-label="What you get">
            <div className="landing-get-row">
              <h3 className="landing-get-row-title">Per-student feedback</h3>
              <p className="landing-step-body">See what each student missed, with feedback tied back to the mark scheme.</p>
            </div>
            <div className="landing-get-row">
              <h3 className="landing-get-row-title">Class weakness diagnosis</h3>
              <p className="landing-step-body">Find the shared weak points that need reteaching across the batch.</p>
            </div>
            <div className="landing-get-row">
              <h3 className="landing-get-row-title">Progress over time</h3>
              <p className="landing-step-body">Track how assignments, batches, and individual students change over time.</p>
            </div>
          </div>
        </section>
        <section className="landing-student landing-reveal landing-delay-7">
          <div>
            <h2 className="landing-section-title">A teacher invited you?</h2>
            <p className="landing-step-body">Download the app, then open it and enter the batch code your teacher shared.</p>
          </div>
          <Link href="/download" className="btn btn-primary">Get the app</Link>
        </section>
      </main>
      <footer className="landing-footer">
        <Logo size={16} />
        <span className="landing-footnote">Teacher-led grading for O/A-Level batches</span>
      </footer>
    </div>
  );
}
