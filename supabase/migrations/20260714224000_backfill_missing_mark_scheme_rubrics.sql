-- Older confirmed assignments can predate rubric rows entirely. Extend the
-- positive seeder to understand numeric Edexcel/Cambridge layouts, then fill
-- only questions that still have no rubric and no applied teacher marks.

create or replace function private.seed_positive_mark_scheme_rubric(p_question_id uuid)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_mark_scheme text;
  v_max_marks integer;
  v_line text;
  v_clean text;
  v_match text[];
  v_code text;
  v_label text;
  v_points integer;
  v_total integer := 0;
  v_seq integer := 0;
  v_has_codes boolean;
  v_context text := '';
  v_pending_points integer := 0;
begin
  select rubric_notes, max_marks into v_mark_scheme, v_max_marks
  from public.assignment_questions where id = p_question_id;
  if v_mark_scheme is null or btrim(v_mark_scheme) = '' or v_max_marks is null then return; end if;

  delete from public.assignment_question_rubric_items where assignment_question_id = p_question_id;
  v_has_codes := v_mark_scheme ~* '([MABCD][1-9])';

  for v_line in
    select btrim(value) from regexp_split_to_table(v_mark_scheme, E'[\\r\\n]+') as value
  loop
    v_clean := btrim(regexp_replace(regexp_replace(v_line, '[|*_#]', ' ', 'g'), '[[:space:]]+', ' ', 'g'));

    if v_has_codes then
      for v_match in select regexp_matches(v_line, '([MABCD][1-9])', 'gi') loop
        exit when v_total >= v_max_marks;
        v_code := upper(v_match[1]);
        v_points := least(substring(v_code from 2)::integer, v_max_marks - v_total);
        v_label := btrim(regexp_replace(regexp_replace(v_clean, '([MABCD][1-9])', ' ', 'gi'), '[[:space:]]+', ' ', 'g'));
        if length(v_label) < 3
          or v_label ~* '^(question|answer|notes?|marks?|acceptable answers?|correct answer|extra information)$'
          or v_label ~* '^total [0-9]+ marks?$'
        then v_label := v_context; end if;
        if length(v_label) < 3 then v_label := 'Award according to the mark scheme'; end if;

        v_seq := v_seq + 1;
        insert into public.assignment_question_rubric_items
          (assignment_question_id, seq, label, points, mark_code, source)
        values
          (p_question_id, v_seq, v_code || ' · ' || left(v_label, 240), v_points, v_code, 'mark_scheme');
        v_total := v_total + v_points;
      end loop;

      if v_clean <> ''
        and v_clean !~* '^(question|answer|notes?|marks?|acceptable answers?|correct answer|extra information)$'
        and v_clean !~* '^total [0-9]+ marks?$'
        and v_clean !~ '^[0-9]+$'
        and v_line !~* '^[[:space:]]*([MABCD][1-9][[:space:]]*)+$'
      then v_context := left(v_clean, 240); end if;
      continue;
    end if;

    if v_clean ~ '^[(]?1[)]?$' then
      v_pending_points := v_pending_points + 1;
      continue;
    end if;

    -- A new sub-question header closes any preceding standalone 1-mark rows.
    if v_clean ~* '^([0-9.]+[[:space:]]*)?[(][a-z][)]' then
      if v_pending_points > 0 and v_total < v_max_marks then
        v_points := least(v_pending_points, v_max_marks - v_total);
        v_seq := v_seq + 1;
        insert into public.assignment_question_rubric_items
          (assignment_question_id, seq, label, points, source)
        values
          (p_question_id, v_seq, left(coalesce(nullif(v_context, ''), 'Award according to the mark scheme'), 240), v_points, 'mark_scheme');
        v_total := v_total + v_points;
      end if;
      v_pending_points := 0;
      v_context := '';
      continue;
    end if;

    if v_clean = ''
      or v_clean ~* '^(question|answer|notes?|marks?|acceptable answers?|correct answer|extra information)$'
      or v_clean ~* '^[(]?[0-9]+[)]?$'
      or v_clean ~* '^total [0-9]+ marks?$'
      or v_clean ~* '^[(]total [0-9]+ marks?[)]$'
    then continue; end if;

    v_match := regexp_match(v_clean, '^(.*[^[:space:]])[[:space:]]+[(]?([1-9])[)]?[[:space:]]*$');
    if v_match is not null then
      if v_pending_points > 0 and v_total < v_max_marks then
        v_points := least(v_pending_points, v_max_marks - v_total);
        v_seq := v_seq + 1;
        insert into public.assignment_question_rubric_items
          (assignment_question_id, seq, label, points, source)
        values
          (p_question_id, v_seq, left(coalesce(nullif(v_context, ''), 'Award according to the mark scheme'), 240), v_points, 'mark_scheme');
        v_total := v_total + v_points;
      end if;
      v_pending_points := 0;
      exit when v_total >= v_max_marks;
      v_points := least(v_match[2]::integer, v_max_marks - v_total);
      v_label := btrim(v_match[1]);
      if v_context <> '' then v_label := v_context || ' / ' || v_label; end if;
      v_seq := v_seq + 1;
      insert into public.assignment_question_rubric_items
        (assignment_question_id, seq, label, points, source)
      values
        (p_question_id, v_seq, left(coalesce(nullif(v_label, ''), 'Award according to the mark scheme'), 240), v_points, 'mark_scheme');
      v_total := v_total + v_points;
      v_context := '';
      continue;
    end if;

    if v_pending_points > 0 and v_total < v_max_marks then
      v_points := least(v_pending_points, v_max_marks - v_total);
      v_seq := v_seq + 1;
      insert into public.assignment_question_rubric_items
        (assignment_question_id, seq, label, points, source)
      values
        (p_question_id, v_seq, left(coalesce(nullif(v_context, ''), 'Award according to the mark scheme'), 240), v_points, 'mark_scheme');
      v_total := v_total + v_points;
      v_pending_points := 0;
      v_context := '';
    end if;
    v_context := left(case when v_context = '' then v_clean else v_context || ' / ' || v_clean end, 240);
  end loop;

  if v_pending_points > 0 and v_total < v_max_marks then
    v_points := least(v_pending_points, v_max_marks - v_total);
    v_seq := v_seq + 1;
    insert into public.assignment_question_rubric_items
      (assignment_question_id, seq, label, points, source)
    values
      (p_question_id, v_seq, left(coalesce(nullif(v_context, ''), 'Award according to the mark scheme'), 240), v_points, 'mark_scheme');
    v_total := v_total + v_points;
  end if;

  if v_seq = 0 then
    v_label := left(btrim(regexp_replace(v_mark_scheme, '[[:space:]]+', ' ', 'g')), 240);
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

do $$
declare
  v_question_id uuid;
begin
  for v_question_id in
    select q.id
    from public.assignment_questions q
    where q.rubric_notes is not null
      and btrim(q.rubric_notes) <> ''
      and not exists (
        select 1 from public.assignment_question_rubric_items i
        where i.assignment_question_id = q.id
      )
      and not exists (
        select 1
        from public.submission_answer_rubric_marks m
        join public.submission_answers a on a.id = m.submission_answer_id
        where a.assignment_question_id = q.id
      )
  loop
    perform private.seed_positive_mark_scheme_rubric(v_question_id);
  end loop;
end;
$$;
