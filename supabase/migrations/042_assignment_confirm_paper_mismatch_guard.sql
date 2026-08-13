-- 042_assignment_confirm_paper_mismatch_guard.sql
-- Close the QP<->MS mismatch bypass at the RPC boundary.
--
-- The web confirm handler already refuses a flagged mismatch unless the teacher
-- acknowledges it (PAPER_MISMATCH_NOT_ACKNOWLEDGED 409). But the underlying RPC
-- was `grant execute ... to authenticated`, so a teacher calling it directly
-- could still lock a draft whose mark scheme does not match the question paper.
--
-- This migration moves the guard into the SECURITY DEFINER RPC itself: confirm
-- is refused when draft_extraction.match_assessment.status = 'needs_review'
-- unless an explicit p_acknowledge_paper_mismatch flag is passed. The old 2-arg
-- function is dropped so there is no ungarded overload left to call.

drop function if exists public.teacher_confirm_assignment_questions(uuid, jsonb);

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
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_teacher_id uuid;
  v_row public.assignments%rowtype;
  v_elem jsonb;
  v_idx integer := 0;
  v_display_order integer;
  v_question_number text;
  v_question_text text;
  v_mark_scheme text;
  v_max_marks integer;
  v_is_selected boolean;
  v_selected_count integer := 0;
  v_total_marks integer := 0;
  v_seen_numbers text[] := '{}';
  v_context jsonb;
begin
  v_teacher_id := private.current_teacher_id();

  if v_teacher_id is null then
    raise exception 'teacher is not authorized'
      using errcode = '42501';
  end if;

  if not private.teacher_has_active_plan(v_teacher_id) then
    raise exception 'teacher plan is not active'
      using errcode = '42501';
  end if;

  select *
    into v_row
    from public.assignments
   where public.assignments.id = p_assignment_id;

  if v_row.id is null or v_row.teacher_id <> v_teacher_id then
    raise exception 'assignment not found'
      using errcode = 'P0002';
  end if;

  if exists (
    select 1
    from public.assignment_deliveries
    where public.assignment_deliveries.assignment_id = p_assignment_id
  ) then
    raise exception 'assignment already delivered'
      using errcode = 'P0001';
  end if;

  if v_row.extraction_status not in ('extracted', 'confirmed') then
    raise exception 'assignment extraction is not ready for confirmation'
      using errcode = 'P0001';
  end if;

  -- QP<->MS mismatch guard: the extraction pipeline flags a likely mismatch as
  -- draft_extraction.match_assessment.status = 'needs_review'. Refuse to lock it
  -- unless the teacher explicitly acknowledged the warning. Enforced here (not
  -- just in the web handler) so a direct RPC call cannot bypass the guard.
  if not coalesce(p_acknowledge_paper_mismatch, false)
     and v_row.draft_extraction is not null
     and v_row.draft_extraction #>> '{match_assessment,status}' = 'needs_review' then
    raise exception 'paper mismatch not acknowledged'
      using errcode = 'P0001';
  end if;

  if p_questions is null or jsonb_typeof(p_questions) <> 'array' or jsonb_array_length(p_questions) = 0 then
    raise exception 'questions payload is required'
      using errcode = '22023';
  end if;

  for v_elem in
    select value
    from jsonb_array_elements(p_questions) as t(value)
  loop
    v_idx := v_idx + 1;
    v_display_order := v_idx;
    v_question_number := btrim(coalesce(v_elem ->> 'question_number', ''));
    v_question_text := btrim(coalesce(v_elem ->> 'question_text', ''));
    v_mark_scheme := btrim(coalesce(v_elem ->> 'mark_scheme_text', ''));
    v_is_selected := coalesce((v_elem ->> 'is_selected')::boolean, false);

    begin
      v_max_marks := (v_elem ->> 'max_marks')::integer;
    exception
      when others then
        raise exception 'invalid max_marks'
          using errcode = '22023';
    end;

    if v_max_marks is null or v_max_marks <= 0 then
      raise exception 'max_marks must be positive'
        using errcode = '22023';
    end if;

    if v_is_selected then
      if v_question_number = '' or v_question_text = '' or v_mark_scheme = '' then
        raise exception 'selected questions require question_number, question_text, and mark_scheme_text'
          using errcode = '22023';
      end if;

      if v_question_number = any (v_seen_numbers) then
        raise exception 'duplicate question_number among selected questions'
          using errcode = '22023';
      end if;

      v_seen_numbers := array_append(v_seen_numbers, v_question_number);
      v_selected_count := v_selected_count + 1;
      v_total_marks := v_total_marks + v_max_marks;
    end if;
  end loop;

  if v_selected_count = 0 then
    raise exception 'at least one selected question is required'
      using errcode = '22023';
  end if;

  delete from public.assignment_questions
   where public.assignment_questions.assignment_id = p_assignment_id;

  v_idx := 0;
  for v_elem in
    select value
    from jsonb_array_elements(p_questions) as t(value)
  loop
    v_idx := v_idx + 1;
    v_display_order := v_idx;
    v_question_number := btrim(coalesce(v_elem ->> 'question_number', ''));
    v_question_text := btrim(coalesce(v_elem ->> 'question_text', ''));
    v_mark_scheme := btrim(coalesce(v_elem ->> 'mark_scheme_text', ''));
    v_is_selected := coalesce((v_elem ->> 'is_selected')::boolean, false);
    v_max_marks := (v_elem ->> 'max_marks')::integer;
    v_context := private.question_context_from_draft(
      v_row.draft_extraction,
      v_question_number,
      v_display_order
    );

    insert into public.assignment_questions (
      assignment_id,
      question_number,
      display_order,
      max_marks,
      question_text,
      rubric_notes,
      question_context,
      is_selected,
      subpart_structure
    )
    values (
      p_assignment_id,
      v_question_number,
      v_display_order,
      v_max_marks,
      nullif(v_question_text, ''),
      nullif(v_mark_scheme, ''),
      v_context,
      v_is_selected,
      '[]'::jsonb
    );
  end loop;

  update public.assignments
     set extraction_status = 'confirmed',
         status = 'ready',
         total_max_marks = v_total_marks
   where public.assignments.id = p_assignment_id
   returning *
    into v_row;

  return query
  select
    v_row.id,
    v_row.status,
    v_row.extraction_status,
    v_row.total_max_marks,
    v_selected_count;
end;
$$;

comment on function public.teacher_confirm_assignment_questions(uuid, jsonb, boolean) is
  'Replaces assignment_questions from teacher review payload, sets assignment ready/confirmed. Requires extracted draft and no delivery. Refuses when draft_extraction.match_assessment.status is needs_review unless p_acknowledge_paper_mismatch is true.';

-- Recreating the function re-applies Supabase's default privileges, which grant
-- execute to anon as well. Revoke from public AND anon so the ACL matches the
-- other teacher RPCs (authenticated + service_role only); anon must never call
-- a teacher mutation, even though the SECURITY DEFINER guard would reject it.
revoke all on function public.teacher_confirm_assignment_questions(uuid, jsonb, boolean) from public, anon;
grant execute on function public.teacher_confirm_assignment_questions(uuid, jsonb, boolean) to authenticated;
