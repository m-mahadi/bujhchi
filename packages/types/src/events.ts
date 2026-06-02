export interface EnrollmentActivatedEvent {
  enrollment_id: string;
  student_id: string;
  batch_id: string;
  activated_at: string;
}

export interface DeliveryClosedEvent {
  delivery_id: string;
  teacher_id: string;
  closed_at: string;
}

export interface RunCompletedEvent {
  run_id: string;
  delivery_id: string;
  teacher_id: string;
  completed_at: string;
}

export type CreditCheckResult = "ok" | "inactive_plan" | "insufficient";

export type CreditChecker = (
  teacherId: string,
  required: number,
) => Promise<CreditCheckResult>;
