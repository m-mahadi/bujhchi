export interface Delivery {
  id: string;
  assignment_id: string;
  teacher_id: string;
  status: string;
  delivered_at: string | null;
  closed_at: string | null;
}
