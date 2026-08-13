export interface CreditLot {
  id: string;
  teacher_id: string;
  total_credits: number;
  remaining_credits: number;
  status: string;
  created_at: string;
  expires_at: string | null;
}
