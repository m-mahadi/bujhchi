import Link from "next/link";
import { notFound } from "next/navigation";

import { TeacherTopBar } from "../../../../../components/teacher-top-bar";
import { Button } from "../../../../../components/ui/button";
import { requireSession } from "../../../../../lib/auth/require-session";
import { loadScanWorkspace } from "../../../../../lib/teacher/scan-batches";
import styles from "./scan.module.css";
import { ScanWorkspaceClient } from "./scan-workspace-client";

export default async function ScanPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params; const { supabase } = await requireSession({ allow: ["teacher"] });
  const teacher = await supabase.from("teachers").select("id, full_name").maybeSingle(); if (!teacher.data?.id) notFound();
  const workspace = await loadScanWorkspace(id, teacher.data.id); if (!workspace) notFound();
  return <div className="page-shell teacher-shell"><TeacherTopBar teacherName={teacher.data.full_name} active="assignments" /><main className="app-content teacher-page teacher-page--wide"><div className={styles.page}><header className={`teacher-page-header ${styles.header}`}><div className="teacher-page-header-copy"><div className="teacher-page-kicker">Paper ingest</div><h1 className="serif teacher-page-title">Prepare class scans</h1><p className="teacher-page-subtitle">{workspace.title} · split papers, draw the outline, then grade one question at a time.</p></div><div className={styles.headerActions}><Button asChild variant="outline"><Link href={`/teacher/deliveries/${id}/results`}>Full results</Link></Button><Button asChild><Link href={`/teacher/deliveries/${id}/grade`}>Open grader →</Link></Button></div></header><ScanWorkspaceClient initial={workspace} /></div></main></div>;
}
