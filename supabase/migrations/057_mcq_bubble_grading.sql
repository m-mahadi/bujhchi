-- Gradescope P2.2: deterministic MCQ/bubble answer keys and scored responses.

create table public.assignment_question_mcq_keys (
  id uuid primary key default gen_random_uuid(),
  assignment_question_id uuid not null references public.assignment_questions(id) on delete cascade,
  item_number integer not null check (item_number > 0),
  correct_choice text not null check (correct_choice in ('A', 'B', 'C', 'D', 'E')),
  points integer not null default 1 check (points > 0),
  unique (assignment_question_id, item_number)
);

create table public.submission_answer_mcq_responses (
  submission_answer_id uuid not null references public.submission_answers(id) on delete cascade,
  mcq_key_id uuid not null references public.assignment_question_mcq_keys(id) on delete cascade,
  selected_choice text check (selected_choice in ('A', 'B', 'C', 'D', 'E')),
  is_correct boolean not null,
  awarded_marks integer not null check (awarded_marks >= 0),
  primary key (submission_answer_id, mcq_key_id)
);

alter table public.assignment_question_mcq_keys enable row level security;
alter table public.submission_answer_mcq_responses enable row level security;
revoke all on public.assignment_question_mcq_keys, public.submission_answer_mcq_responses from anon, authenticated;

create or replace function public.teacher_replace_mcq_answer_key(p_teacher_id uuid, p_question_id uuid, p_key jsonb)
returns setof public.assignment_question_mcq_keys language plpgsql security definer set search_path = '' as $$
declare v_item jsonb; v_max integer; v_total integer := 0;
begin
  perform private.assert_teacher_owns_question(p_teacher_id, p_question_id);
  if jsonb_typeof(p_key) <> 'array' or jsonb_array_length(p_key) = 0 then raise exception 'answer key is required' using errcode = '22023'; end if;
  select max_marks into v_max from public.assignment_questions where id = p_question_id;
  delete from public.assignment_question_mcq_keys where assignment_question_id = p_question_id;
  for v_item in select value from jsonb_array_elements(p_key) loop
    v_total := v_total + (v_item->>'points')::integer;
    insert into public.assignment_question_mcq_keys (assignment_question_id, item_number, correct_choice, points)
    values (p_question_id, (v_item->>'item_number')::integer, upper(v_item->>'correct_choice'), (v_item->>'points')::integer);
  end loop;
  if v_total > v_max then raise exception 'answer key exceeds question marks' using errcode = '22023'; end if;
  return query select * from public.assignment_question_mcq_keys where assignment_question_id = p_question_id order by item_number;
end;
$$;

create or replace function public.teacher_grade_mcq_answer(p_teacher_id uuid, p_answer_id uuid, p_responses jsonb)
returns public.submission_answers language plpgsql security definer set search_path = '' as $$
declare v_answer public.submission_answers%rowtype; v_key public.assignment_question_mcq_keys%rowtype; v_selected text; v_total integer := 0;
begin
  perform private.assert_teacher_owns_answer(p_teacher_id, p_answer_id);
  if jsonb_typeof(p_responses) <> 'array' then raise exception 'responses must be an array' using errcode = '22023'; end if;
  select * into v_answer from public.submission_answers where id = p_answer_id;
  if not exists (select 1 from public.assignment_question_mcq_keys where assignment_question_id = v_answer.assignment_question_id) then raise exception 'answer key not found' using errcode = 'P0002'; end if;
  delete from public.submission_answer_mcq_responses where submission_answer_id = p_answer_id;
  for v_key in select * from public.assignment_question_mcq_keys where assignment_question_id = v_answer.assignment_question_id order by item_number loop
    select upper(value->>'selected_choice') into v_selected from jsonb_array_elements(p_responses) where (value->>'item_number')::integer = v_key.item_number;
    if v_selected is not null and v_selected not in ('A','B','C','D','E') then raise exception 'invalid choice' using errcode = '22023'; end if;
    insert into public.submission_answer_mcq_responses (submission_answer_id, mcq_key_id, selected_choice, is_correct, awarded_marks)
    values (p_answer_id, v_key.id, v_selected, v_selected = v_key.correct_choice, case when v_selected = v_key.correct_choice then v_key.points else 0 end);
    if v_selected = v_key.correct_choice then v_total := v_total + v_key.points; end if;
  end loop;
  update public.submission_answers set awarded_marks = least(v_total, max_marks), status = 'graded' where id = p_answer_id returning * into v_answer;
  return v_answer;
end;
$$;

revoke all on function public.teacher_replace_mcq_answer_key(uuid, uuid, jsonb), public.teacher_grade_mcq_answer(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.teacher_replace_mcq_answer_key(uuid, uuid, jsonb), public.teacher_grade_mcq_answer(uuid, uuid, jsonb) to service_role;
