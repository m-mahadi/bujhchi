-- allow a 'generated' status for staged original (AI-generated) questions that
-- are held separately from the live past-paper bank until the launch swap.
alter table public.question_bank_questions drop constraint if exists question_bank_questions_status_check;
alter table public.question_bank_questions
  add constraint question_bank_questions_status_check
  check (status = any (array['active'::text, 'disabled'::text, 'generated'::text]));
