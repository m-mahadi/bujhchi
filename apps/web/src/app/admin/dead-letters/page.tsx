import { loadDeadLetterJobs } from "../../../lib/admin/support-views";
import { DeadLetterActions } from "./dead-letter-actions";

export default async function AdminDeadLettersPage() {
  const jobs = await loadDeadLetterJobs(100);

  return (
    <div>
      <div className="results-header">
        <div className="section-kicker">Operations</div>
        <h1 className="serif results-title">Dead-lettered grading jobs</h1>
        <p className="diagnosis-muted">
          Retry re-grades the one answer (reopening its run); dismiss removes the message without re-grading.
        </p>
      </div>
      <DeadLetterActions jobs={jobs} />
    </div>
  );
}
