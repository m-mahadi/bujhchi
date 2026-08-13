-- Server-side aggregation for the question bank picker (avoids PostgREST's
-- 1000-row default cap that broke client-side subject/topic counting).
create or replace function public.question_bank_subjects()
returns table (board text, subject text, question_count bigint)
language sql
stable
security definer
set search_path = public
as $$
  select board, subject, count(*)::bigint
  from public.question_bank_questions
  where status = 'active'
  group by board, subject
  order by board, count(*) desc;
$$;

create or replace function public.question_bank_topics_with_counts(p_board text, p_subject text)
returns table (
  id uuid, board text, subject text, spec_code text,
  topic_number integer, topic_slug text, topic_name text, question_count bigint
)
language sql
stable
security definer
set search_path = public
as $$
  select t.id, t.board, t.subject, t.spec_code, t.topic_number, t.topic_slug, t.topic_name,
         count(q.id)::bigint
  from public.question_bank_topics t
  left join public.question_bank_questions q
    on q.topic_id = t.id and q.status = 'active'
  where t.board = p_board and t.subject = p_subject and t.status = 'active'
  group by t.id, t.board, t.subject, t.spec_code, t.topic_number, t.topic_slug, t.topic_name
  order by t.topic_number;
$$;

grant execute on function public.question_bank_subjects() to authenticated, service_role;
grant execute on function public.question_bank_topics_with_counts(text, text) to authenticated, service_role;
