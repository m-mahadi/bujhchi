-- Gradescope P1.3: lightweight JSON overlays for teacher annotations.

alter table public.submission_answers
  add column teacher_annotations jsonb not null default '[]'::jsonb,
  add constraint submission_answers_teacher_annotations_array
    check (jsonb_typeof(teacher_annotations) = 'array');

create or replace function public.teacher_set_answer_annotations(
  p_teacher_id uuid,
  p_answer_id uuid,
  p_annotations jsonb
) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.assert_teacher_owns_answer(p_teacher_id, p_answer_id);
  if jsonb_typeof(p_annotations) <> 'array' then
    raise exception 'annotations must be an array' using errcode = '22023';
  end if;
  update public.submission_answers
  set teacher_annotations = p_annotations
  where id = p_answer_id;
  return p_annotations;
end;
$$;

revoke all on function public.teacher_set_answer_annotations(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.teacher_set_answer_annotations(uuid, uuid, jsonb) to service_role;
