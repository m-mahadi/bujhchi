-- Seed manual grading rubrics from the mark scheme teachers actually receive.
-- Cambridge/Edexcel codes commonly appear in table cells, after an answer, or
-- on their own line. Manual marking is additive from zero.

create or replace function private.seed_positive_mark_scheme_rubric(p_question_id uuid)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_mark_scheme text;
  v_max_marks integer;
  v_line text;
  v_clean text;
  v_previous text := '';
  v_match text[];
  v_code text;
  v_label text;
  v_points integer;
  v_total integer := 0;
  v_seq integer := 0;
begin
  select rubric_notes, max_marks into v_mark_scheme, v_max_marks
  from public.assignment_questions where id = p_question_id;
  if v_mark_scheme is null or btrim(v_mark_scheme) = '' or v_max_marks is null then return; end if;

  delete from public.assignment_question_rubric_items where assignment_question_id = p_question_id;

  for v_line in
    select btrim(value) from regexp_split_to_table(v_mark_scheme, E'[\\r\\n]+') as value
  loop
    v_clean := btrim(regexp_replace(regexp_replace(v_line, '[|*_#]', ' ', 'g'), '\\s+', ' ', 'g'));
    for v_match in select regexp_matches(v_line, '([MABCD][1-9])', 'gi') loop
      exit when v_total >= v_max_marks;
      v_code := upper(v_match[1]);
      v_points := least(substring(v_code from 2)::integer, v_max_marks - v_total);
      v_label := btrim(regexp_replace(regexp_replace(v_clean, '([MABCD][1-9])', ' ', 'gi'), '\\s+', ' ', 'g'));
      if length(v_label) < 3
        or v_label ~* '^(question|answer|notes?|marks?|acceptable answers?|extra information)$'
        or v_label ~* '^total [0-9]+ marks?$'
      then v_label := v_previous; end if;
      if length(v_label) < 3 then v_label := 'Award according to the mark scheme'; end if;

      v_seq := v_seq + 1;
      insert into public.assignment_question_rubric_items
        (assignment_question_id, seq, label, points, mark_code, source)
      values
        (p_question_id, v_seq, v_code || ' · ' || left(v_label, 240), v_points, v_code, 'mark_scheme');
      v_total := v_total + v_points;
    end loop;

    if v_clean <> ''
      and v_clean !~* '^(question|answer|notes?|marks?|acceptable answers?|extra information)$'
      and v_clean !~* '^total [0-9]+ marks?$'
      and v_clean !~ '^[0-9]+$'
      and v_line !~* '^[[:space:]]*([MABCD][1-9][[:space:]]*)+$'
    then v_previous := v_clean; end if;
  end loop;

  if v_seq = 0 then
    v_label := coalesce(nullif(left(v_previous, 240), ''), 'Award according to the mark scheme');
    insert into public.assignment_question_rubric_items
      (assignment_question_id, seq, label, points, source)
    values
      (p_question_id, 1, 'Mark scheme · ' || v_label, v_max_marks, 'mark_scheme');
  elsif v_total < v_max_marks then
    insert into public.assignment_question_rubric_items
      (assignment_question_id, seq, label, points, source)
    values
      (p_question_id, v_seq + 1, 'Remaining credit according to the mark scheme', v_max_marks - v_total, 'mark_scheme');
  end if;

  update public.assignment_questions set scoring_method = 'positive' where id = p_question_id;
end;
$$;

revoke all on function private.seed_positive_mark_scheme_rubric(uuid) from public, anon, authenticated;
grant execute on function private.seed_positive_mark_scheme_rubric(uuid) to service_role;

-- Keep the validated confirmation transaction, but wrap its old implementation
-- so rubric replacement remains part of the same commit.
alter function public.teacher_confirm_assignment_questions(uuid, jsonb, boolean) set schema private;

create or replace function public.teacher_confirm_assignment_questions(
  p_assignment_id uuid,
  p_questions jsonb,
  p_acknowledge_paper_mismatch boolean default false
)
returns table (
  assignment_id uuid,
  status text,
  extraction_status text,
  total_max_marks integer,
  confirmed_question_count integer
)
language plpgsql security definer set search_path = '' as $$
declare
  v_result record;
  v_question_id uuid;
begin
  select * into v_result
  from private.teacher_confirm_assignment_questions(
    p_assignment_id, p_questions, p_acknowledge_paper_mismatch
  );

  for v_question_id in
    select id from public.assignment_questions
    where public.assignment_questions.assignment_id = p_assignment_id and is_selected = true
  loop
    perform private.seed_positive_mark_scheme_rubric(v_question_id);
  end loop;

  return query select
    v_result.assignment_id,
    v_result.status,
    v_result.extraction_status,
    v_result.total_max_marks,
    v_result.confirmed_question_count;
end;
$$;

comment on function public.teacher_confirm_assignment_questions(uuid, jsonb, boolean) is
  'Confirms questions and atomically seeds additive rubric criteria from Cambridge/Edexcel mark-scheme codes.';
revoke all on function private.teacher_confirm_assignment_questions(uuid, jsonb, boolean)
  from public, anon, authenticated, service_role;
revoke all on function public.teacher_confirm_assignment_questions(uuid, jsonb, boolean)
  from public, anon;
grant execute on function public.teacher_confirm_assignment_questions(uuid, jsonb, boolean)
  to authenticated;

-- Repair only untouched generic fallbacks. Rubrics already applied to student
-- work remain unchanged so a migration never discards a teacher's grading.
do $$
declare
  v_question_id uuid;
begin
  for v_question_id in
    select q.id
    from public.assignment_questions q
    where q.scoring_method = 'negative'
      and (select count(*) from public.assignment_question_rubric_items i where i.assignment_question_id = q.id) = 3
      and (select array_agg(i.label order by i.seq) from public.assignment_question_rubric_items i where i.assignment_question_id = q.id)
        = array['Full marks', 'Partial', 'Zero']::text[]
      and not exists (
        select 1
        from public.submission_answer_rubric_marks m
        join public.assignment_question_rubric_items i on i.id = m.rubric_item_id
        where i.assignment_question_id = q.id
      )
  loop
    perform private.seed_positive_mark_scheme_rubric(v_question_id);
  end loop;
end;
$$;
