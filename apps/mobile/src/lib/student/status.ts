// Shared mapping of submission/self-practice statuses to a label + display tone,
// so every screen renders the same vocabulary (Block 23 status set).

import type { Tone } from "../../theme/tokens";

export interface StatusDisplay {
  label: string;
  tone: Tone;
}

const DELIVERY_STATUS: Record<string, StatusDisplay> = {
  not_started: { label: "Not started", tone: "ink" },
  in_progress: { label: "In progress", tone: "straw" },
  submitted: { label: "Submitted", tone: "sage" },
  locked_for_processing: { label: "Processing", tone: "ink" },
  results_ready: { label: "Results ready", tone: "accent" },
  missed_not_submitted: { label: "Missed", tone: "clay" },
};

export function deliveryStatus(status: string): StatusDisplay {
  return DELIVERY_STATUS[status] ?? { label: status, tone: "ink" };
}

export function hasResults(status: string): boolean {
  return status === "results_ready";
}

export function isOpenForWork(status: string): boolean {
  return status === "not_started" || status === "in_progress";
}

const SELF_PRACTICE_STATUS: Record<string, StatusDisplay> = {
  not_started: { label: "Not started", tone: "ink" },
  uploaded: { label: "Marking…", tone: "straw" },
  graded: { label: "Marked", tone: "sage" },
  blank: { label: "Blank", tone: "ink" },
  input_unreadable: { label: "Unreadable", tone: "clay" },
  system_failure: { label: "Failed", tone: "clay" },
};

export function selfPracticeStatus(status: string): StatusDisplay {
  return SELF_PRACTICE_STATUS[status] ?? { label: status, tone: "ink" };
}
