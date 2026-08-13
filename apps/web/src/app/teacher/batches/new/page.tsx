import Link from "next/link";

import { CreateBatchForm } from "../../../../components/create-batch-form";
import { TeacherTopBar } from "../../../../components/teacher-top-bar";
import { requireSession } from "../../../../lib/auth/require-session";

import styles from "./new-batch.module.css";

export default async function NewBatchPage() {
  const { supabase, session } = await requireSession({ allow: ["teacher", "admin"] });
  const teacher = await supabase
    .from("teachers")
    .select("full_name")
    .eq("auth_user_id", session.userId)
    .maybeSingle();

  return (
    <div className="page-shell teacher-shell">
      <TeacherTopBar teacherName={teacher.data?.full_name ?? "Teacher"} active="home" />

      <main className="app-content teacher-page">
        <div className={styles.page}>
          <div className={styles.header}>
            <Link href="/teacher/home" className={styles.back}>
              Back to home
            </Link>

            <div className={styles.kicker}>New batch</div>
            <h1 className={styles.title}>Create a class</h1>
            <p className={styles.subtitle}>
              Give your class a name and subject. You'll get a join code to share with your
              students, and a place to deliver assignments and read reports.
            </p>
          </div>

          <div className={styles.formCard}>
            <CreateBatchForm />
          </div>
        </div>
      </main>
    </div>
  );
}
