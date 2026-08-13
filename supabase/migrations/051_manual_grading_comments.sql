-- Gradescope P0.4: persistent teacher comments on manually graded answers.

alter table public.submission_answers add column teacher_comment text;

create or replace function public.teacher_set_answer_comment(
  p_teacher_id uuid, p_answer_id uuid, p_teacher_comment text
) returns public.submission_answers
language plpgsql security definer set search_path = '' as $$
declare v_answer public.submission_answers%rowtype;
begin
  perform private.assert_teacher_owns_answer(p_teacher_id, p_answer_id);
  update public.submission_answers
  set teacher_comment = nullif(btrim(p_teacher_comment), '')
  where id = p_answer_id returning * into v_answer;
  return v_answer;
end;
$$;

revoke all on function public.teacher_set_answer_comment(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.teacher_set_answer_comment(uuid, uuid, text) to service_role;

