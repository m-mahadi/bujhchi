-- Soft-archive for assignment deliveries: hides a delivery from the teacher's
-- lists without deleting student submissions/grades (frozen snapshots remain).
alter table public.assignment_deliveries
  add column if not exists archived_at timestamptz;
