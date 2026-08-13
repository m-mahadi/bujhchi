-- Diagram questions get their per-question PDF stored (figures matter);
-- text-only questions render as LaTeX from question_text (no storage).
alter table public.question_bank_questions
  add column if not exists has_diagram boolean not null default false;

-- Private bucket; the web app serves via service-role signed URLs (mirrors the
-- self-practice question-paper pattern). No public policy.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('question-bank', 'question-bank', false, 5242880, array['application/pdf'])
on conflict (id) do nothing;
