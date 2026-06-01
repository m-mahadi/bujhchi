// Student-facing sanitized delivery read contracts (Block 23).
//
// These are RESPONSE shapes only: the student dashboard and question view are
// GET endpoints with no request body. The student never sees mark scheme text,
// so it is absent from every shape here by construction.

export interface StudentDeliveryListItem {
  delivery_id: string;
  assignment_title: string;
  batch_name: string;
  deadline: string; // ISO 8601 UTC
  submission_status: string; // submissions.status for the requesting student
  question_count: number;
  total_max_marks: number;
}

export interface StudentDeliveryListResponse {
  deliveries: StudentDeliveryListItem[];
}

export interface StudentDeliveryQuestion {
  display_order: number;
  question_number: string;
  question_text: string;
  max_marks: number;
}

export interface StudentDeliveryDetailResponse {
  delivery_id: string;
  assignment_title: string;
  batch_name: string;
  deadline: string; // ISO 8601 UTC
  submission_status: string;
  question_count: number;
  total_max_marks: number;
  questions: StudentDeliveryQuestion[];
}
