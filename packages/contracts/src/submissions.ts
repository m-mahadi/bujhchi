// Submission lifecycle response contracts (Block 26). The submit/reopen
// endpoints take no request body; the submission is identified by the path id.

export interface SubmitSubmissionResponse {
  submission_id: string;
  status: "submitted";
  submitted_at: string;
}

export interface ReopenSubmissionResponse {
  submission_id: string;
  status: "in_progress";
  reopen_count: number;
}
