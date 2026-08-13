-- Gradescope P2.3: teacher-built online MCQ and free-response assignments.

alter table public.assignments add column assignment_format text not null default 'paper' check (assignment_format in ('paper', 'online'));
alter table public.assignment_questions
  add column response_type text not null default 'file_upload' check (response_type in ('file_upload', 'mcq', 'free_response')),
  add column online_options jsonb not null default '[]'::jsonb check (jsonb_typeof(online_options) = 'array');
alter table public.submission_answers add column online_response jsonb;

create or replace function public.teacher_create_online_assignment(p_teacher_id uuid, p_title text, p_subject text, p_questions jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_assignment_id uuid; v_question jsonb; v_question_id uuid; v_order integer := 0; v_total integer := 0; v_choice text; v_marks integer;
begin
  if not private.teacher_has_active_plan(p_teacher_id) then raise exception 'teacher plan is not active' using errcode = '42501'; end if;
  if btrim(p_title) = '' or jsonb_typeof(p_questions) <> 'array' or jsonb_array_length(p_questions) = 0 then raise exception 'title and questions are required' using errcode = '22023'; end if;
  insert into public.assignments (teacher_id, title, subject, assignment_format, grading_mode, extraction_status, status, total_max_marks)
  values (p_teacher_id, btrim(p_title), nullif(btrim(p_subject), ''), 'online', 'manual', 'confirmed', 'ready', 0) returning id into v_assignment_id;
  for v_question in select value from jsonb_array_elements(p_questions) loop
    v_order := v_order + 1; v_marks := (v_question->>'max_marks')::integer; v_total := v_total + v_marks;
    if v_marks <= 0 or v_question->>'response_type' not in ('mcq', 'free_response') or btrim(v_question->>'question_text') = '' then raise exception 'invalid online question' using errcode = '22023'; end if;
    insert into public.assignment_questions (assignment_id, question_number, display_order, max_marks, question_text, rubric_notes, response_type, online_options)
    values (v_assignment_id, v_order::text, v_order, v_marks, btrim(v_question->>'question_text'), case when v_question->>'response_type' = 'mcq' then 'Deterministic online MCQ key.' else 'Teacher manual rubric.' end, v_question->>'response_type', coalesce(v_question->'options', '[]'::jsonb)) returning id into v_question_id;
    if v_question->>'response_type' = 'mcq' then
      if jsonb_array_length(coalesce(v_question->'options', '[]'::jsonb)) < 2 then raise exception 'MCQ options are required' using errcode = '22023'; end if;
      v_choice := upper(v_question->>'correct_choice');
      if v_choice not in ('A','B','C','D','E') or ascii(v_choice) - 64 > jsonb_array_length(v_question->'options') then raise exception 'invalid correct choice' using errcode = '22023'; end if;
      insert into public.assignment_question_mcq_keys (assignment_question_id, item_number, correct_choice, points) values (v_question_id, 1, v_choice, v_marks);
    else
      insert into public.assignment_question_rubric_items (assignment_question_id, seq, label, points, source) values
        (v_question_id, 1, 'Full credit', 0, 'teacher'),
        (v_question_id, 2, 'Partial response', -greatest(1, floor(v_marks / 2.0)::integer), 'teacher'),
        (v_question_id, 3, 'No credit', -v_marks, 'teacher');
    end if;
  end loop;
  update public.assignments set total_max_marks = v_total where id = v_assignment_id;
  return v_assignment_id;
end;
$$;

create or replace function public.student_submit_online_answer(p_answer_id uuid, p_response jsonb)
returns public.submission_answers language plpgsql security definer set search_path = '' as $$
declare v_student_id uuid; v_answer public.submission_answers%rowtype; v_type text; v_options jsonb; v_choice text; v_key public.assignment_question_mcq_keys%rowtype; v_text text;
begin
  v_student_id := private.current_student_id(); if v_student_id is null then raise exception 'student required' using errcode = '42501'; end if;
  select a.* into v_answer from public.submission_answers a join public.submissions s on s.id = a.submission_id join public.assignment_deliveries d on d.id = s.assignment_delivery_id
  where a.id = p_answer_id and a.student_id = v_student_id and d.status in ('published', 'open') and d.deadline > now();
  if v_answer.id is null then raise exception 'answer not found' using errcode = 'P0002'; end if;
  select response_type, online_options into v_type, v_options from public.assignment_questions where id = v_answer.assignment_question_id;
  if v_type = 'mcq' then
    v_choice := upper(p_response->>'selected_choice'); if v_choice not in ('A','B','C','D','E') or ascii(v_choice) - 64 > jsonb_array_length(v_options) then raise exception 'invalid choice' using errcode = '22023'; end if;
    select * into v_key from public.assignment_question_mcq_keys where assignment_question_id = v_answer.assignment_question_id and item_number = 1;
    delete from public.submission_answer_mcq_responses where submission_answer_id = p_answer_id;
    insert into public.submission_answer_mcq_responses (submission_answer_id, mcq_key_id, selected_choice, is_correct, awarded_marks)
    values (p_answer_id, v_key.id, v_choice, v_choice = v_key.correct_choice, case when v_choice = v_key.correct_choice then v_key.points else 0 end);
    update public.submission_answers set online_response = jsonb_build_object('selected_choice', v_choice), awarded_marks = case when v_choice = v_key.correct_choice then least(v_key.points, max_marks) else 0 end, status = 'graded' where id = p_answer_id returning * into v_answer;
  elsif v_type = 'free_response' then
    v_text := btrim(p_response->>'text'); if v_text = '' or length(v_text) > 10000 then raise exception 'response text required' using errcode = '22023'; end if;
    update public.submission_answers set online_response = jsonb_build_object('text', v_text), status = 'uploaded', awarded_marks = null where id = p_answer_id returning * into v_answer;
  else raise exception 'question is not online' using errcode = '22023'; end if;
  update public.submissions set status = case when status = 'not_started' then 'in_progress' else status end where id = v_answer.submission_id;
  return v_answer;
end;
$$;

revoke all on function public.teacher_create_online_assignment(uuid, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.teacher_create_online_assignment(uuid, text, text, jsonb) to service_role;
revoke all on function public.student_submit_online_answer(uuid, jsonb) from public, anon;
grant execute on function public.student_submit_online_answer(uuid, jsonb) to authenticated;
