-- Gradescope P0.3: atomic manual rubric grading operations.

create or replace function private.recompute_rubric_answer(p_answer_id uuid)
returns public.submission_answers
language plpgsql security definer set search_path = '' as $$
declare
  v_answer public.submission_answers%rowtype;
  v_method text;
  v_ceiling boolean;
  v_floor boolean;
  v_score integer;
begin
  select * into v_answer from public.submission_answers where id = p_answer_id;
  if v_answer.id is null then raise exception 'answer not found' using errcode = 'P0002'; end if;
  select scoring_method, score_ceiling, score_floor into v_method, v_ceiling, v_floor
  from public.assignment_questions where id = v_answer.assignment_question_id;
  select (case when v_method = 'positive' then 0 else v_answer.max_marks end)
         + v_answer.point_adjustment + coalesce(sum(i.points), 0)
  into v_score
  from public.submission_answer_rubric_marks m
  join public.assignment_question_rubric_items i on i.id = m.rubric_item_id
  where m.submission_answer_id = p_answer_id;
  if v_ceiling then v_score := least(v_score, v_answer.max_marks); end if;
  if v_floor then v_score := greatest(v_score, 0); end if;
  update public.submission_answers set awarded_marks = v_score, status = 'graded'
  where id = p_answer_id returning * into v_answer;
  return v_answer;
end;
$$;

create or replace function private.assert_teacher_owns_answer(p_teacher_id uuid, p_answer_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.teacher_has_active_plan(p_teacher_id) then raise exception 'teacher plan is not active' using errcode = '42501'; end if;
  if not exists (
    select 1 from public.submission_answers a
    join public.assignment_questions q on q.id = a.assignment_question_id
    join public.assignments x on x.id = q.assignment_id
    where a.id = p_answer_id and x.teacher_id = p_teacher_id
  ) then raise exception 'answer not found' using errcode = 'P0002'; end if;
end;
$$;

create or replace function private.assert_teacher_owns_question(p_teacher_id uuid, p_question_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.teacher_has_active_plan(p_teacher_id) then raise exception 'teacher plan is not active' using errcode = '42501'; end if;
  if not exists (
    select 1 from public.assignment_questions q join public.assignments x on x.id = q.assignment_id
    where q.id = p_question_id and x.teacher_id = p_teacher_id
  ) then raise exception 'question not found' using errcode = 'P0002'; end if;
end;
$$;

create or replace function public.teacher_set_answer_rubric_marks(
  p_teacher_id uuid, p_answer_id uuid, p_rubric_item_id uuid default null,
  p_applied boolean default null, p_point_adjustment integer default null
) returns public.submission_answers
language plpgsql security definer set search_path = '' as $$
declare v_answer public.submission_answers%rowtype;
begin
  perform private.assert_teacher_owns_answer(p_teacher_id, p_answer_id);
  if p_rubric_item_id is not null then
    if p_applied is null then raise exception 'applied is required' using errcode = '22023'; end if;
    if p_applied then
      insert into public.submission_answer_rubric_marks (submission_answer_id, rubric_item_id)
      values (p_answer_id, p_rubric_item_id) on conflict do nothing;
    else
      delete from public.submission_answer_rubric_marks
      where submission_answer_id = p_answer_id and rubric_item_id = p_rubric_item_id;
    end if;
  end if;
  if p_point_adjustment is not null then
    update public.submission_answers set point_adjustment = p_point_adjustment where id = p_answer_id;
  end if;
  v_answer := private.recompute_rubric_answer(p_answer_id);
  return v_answer;
end;
$$;

create or replace function public.teacher_add_rubric_item(
  p_teacher_id uuid, p_question_id uuid, p_label text, p_points integer
) returns public.assignment_question_rubric_items
language plpgsql security definer set search_path = '' as $$
declare v_item public.assignment_question_rubric_items%rowtype;
begin
  perform private.assert_teacher_owns_question(p_teacher_id, p_question_id);
  insert into public.assignment_question_rubric_items (assignment_question_id, seq, label, points, source)
  select p_question_id, coalesce(max(seq), 0) + 1, btrim(p_label), p_points, 'teacher'
  from public.assignment_question_rubric_items where assignment_question_id = p_question_id
  returning * into v_item;
  return v_item;
end;
$$;

create or replace function public.teacher_update_rubric_item(
  p_teacher_id uuid, p_item_id uuid, p_label text, p_points integer
) returns public.assignment_question_rubric_items
language plpgsql security definer set search_path = '' as $$
declare v_item public.assignment_question_rubric_items%rowtype; v_answer_id uuid;
begin
  select * into v_item from public.assignment_question_rubric_items where id = p_item_id;
  if v_item.id is null then raise exception 'rubric item not found' using errcode = 'P0002'; end if;
  perform private.assert_teacher_owns_question(p_teacher_id, v_item.assignment_question_id);
  update public.assignment_question_rubric_items set label = btrim(p_label), points = p_points where id = p_item_id returning * into v_item;
  for v_answer_id in select submission_answer_id from public.submission_answer_rubric_marks where rubric_item_id = p_item_id loop
    perform private.recompute_rubric_answer(v_answer_id);
  end loop;
  return v_item;
end;
$$;

create or replace function public.teacher_delete_rubric_item(p_teacher_id uuid, p_item_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_question_id uuid; v_answer_ids uuid[];
begin
  select assignment_question_id into v_question_id from public.assignment_question_rubric_items where id = p_item_id;
  if v_question_id is null then raise exception 'rubric item not found' using errcode = 'P0002'; end if;
  perform private.assert_teacher_owns_question(p_teacher_id, v_question_id);
  select coalesce(array_agg(submission_answer_id), '{}') into v_answer_ids
  from public.submission_answer_rubric_marks where rubric_item_id = p_item_id;
  delete from public.assignment_question_rubric_items where id = p_item_id;
  for i in 1..coalesce(array_length(v_answer_ids, 1), 0) loop
    perform private.recompute_rubric_answer(v_answer_ids[i]);
  end loop;
end;
$$;

revoke all on function public.teacher_set_answer_rubric_marks(uuid, uuid, uuid, boolean, integer) from public, anon, authenticated;
revoke all on function public.teacher_add_rubric_item(uuid, uuid, text, integer) from public, anon, authenticated;
revoke all on function public.teacher_update_rubric_item(uuid, uuid, text, integer) from public, anon, authenticated;
revoke all on function public.teacher_delete_rubric_item(uuid, uuid) from public, anon, authenticated;
grant execute on function public.teacher_set_answer_rubric_marks(uuid, uuid, uuid, boolean, integer) to service_role;
grant execute on function public.teacher_add_rubric_item(uuid, uuid, text, integer) to service_role;
grant execute on function public.teacher_update_rubric_item(uuid, uuid, text, integer) to service_role;
grant execute on function public.teacher_delete_rubric_item(uuid, uuid) to service_role;
