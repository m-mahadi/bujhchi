-- Return only card/search metadata. Some legacy question_text rows contain an
-- entire OCR'd paper, so sending the raw column makes a 100-card topic several MB.
-- ponytail: 500 characters covers card search; add an indexed search column only
-- if teachers need matching beyond the question's opening text.
create or replace function public.question_bank_browse(
  p_teacher_id uuid,
  p_topic_id uuid
)
returns table (
  id uuid,
  label text,
  year text,
  session text,
  max_marks integer,
  search_text text,
  has_diagram boolean,
  seen boolean
)
language sql
stable
set search_path = ''
as $$
  select
    q.id,
    coalesce(nullif(btrim(q.source_meta ->> 'question_label'), ''), 'Question'),
    nullif(btrim(q.source_meta ->> 'year'), ''),
    nullif(btrim(q.source_meta ->> 'session'), ''),
    q.max_marks,
    left(q.question_text, 500),
    true,
    exists (
      select 1
      from public.teacher_question_usage u
      where u.teacher_id = p_teacher_id
        and u.question_bank_question_id = q.id
    )
  from public.question_bank_questions q
  where q.topic_id = p_topic_id
    and q.status = 'active'
    and q.question_storage_path is not null
    and q.mark_scheme_storage_path is not null
    and nullif(btrim(q.mark_scheme_text), '') is not null
  order by 8, q.id;
$$;

revoke all on function public.question_bank_browse(uuid, uuid) from public, anon, authenticated;
grant execute on function public.question_bank_browse(uuid, uuid) to service_role;
