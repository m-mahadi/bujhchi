import Link from "next/link";
import { redirect } from "next/navigation";

import { Logo } from "../../../components/logo";
import { SignOutButton } from "../../../components/sign-out-button";
import { requireSession } from "../../../lib/auth/require-session";

export default async function StudentHomePage() {
  const { supabase } = await requireSession({ allow: ["student"] });

  const { data: student } = await supabase
    .from("students")
    .select("full_name, email")
    .maybeSingle();

  return (
    <div className="page-shell bj-dark">
      <header className="app-topbar student-topbar">
        <Logo size={17} />
        <SignOutButton />
      </header>

      <main className="student-home-main">
        <span className="pill">Student account</span>
        <h1 className="serif student-home-title">Use the Bujhchi mobile app for assignments.</h1>
        <p className="student-home-lede">
          {student?.full_name ? `Signed in as ${student.full_name}. ` : ""}
          Photograph answers, submit work, and read feedback from your phone — that is where the
          classroom loop lives.
        </p>
        <div className="section-card">
          <div className="section-kicker">What works on web today</div>
          <p className="student-home-copy">
            You can sign in here to verify your account ({student?.email ?? "student"}). Assignment
            capture and uploads are available in the mobile app once you join a batch.
          </p>
        </div>
        <p className="student-home-footnote">
          Teachers should use <Link href="/teacher/home">the web home</Link> instead.
        </p>
      </main>
    </div>
  );
}
