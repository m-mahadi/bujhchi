-- 048_teacher_rubrics.sql
-- Gradescope P0.1: teacher-owned rubric model. The existing Gemini extraction
-- has already produced rubric_notes before confirm; this migration turns its
-- familiar M/A/B lines into an editable first draft without another AI call.

alter table public.assignments
  add column grading_mode text not null default 'ai',
  add constraint assignments_grading_mode_check
    check (grading_mode in ('ai', 'manual', 'ai_assist'));

alter table public.assignment_questions
  add column scoring_method text not null default 'negative',
  add column score_ceiling boolean not null default true,
  add column score_floor boolean not null default true,
  add constraint assignment_questions_scoring_method_check
    check (scoring_method in ('positive', 'negative'));

alter table public.submission_answers
  add column point_adjustment integer not null default 0;

create table public.assignment_question_rubric_items (
  id uuid primary key default gen_random_uuid(),
  assignment_question_id uuid not null references public.assignment_questions (id) on delete cascade,
  seq integer not null,
  label text not null,
  points integer not null,
  mark_code text,
  source text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint assignment_question_rubric_items_seq_unique unique (assignment_question_id, seq),
  constraint assignment_question_rubric_items_label_nonempty check (btrim(label) <> ''),
  constraint assignment_question_rubric_items_source_check check (source in ('mark_scheme', 'teacher'))
);

create trigger set_updated_at
  before update on public.assignment_question_rubric_items
  for each row execute function public.set_updated_at();

create table public.submission_answer_rubric_marks (
  submission_answer_id uuid not null references public.submission_answers (id) on delete cascade,
  rubric_item_id uuid not null references public.assignment_question_rubric_items (id) on delete cascade,
  applied_at timestamptz not null default now(),
  primary key (submission_answer_id, rubric_item_id)
);

create index idx_submission_answer_rubric_marks_rubric_item_id
  on public.submission_answer_rubric_marks (rubric_item_id);

create or replace function private.teacher_owns_rubric_item(p_rubric_item_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.assignment_question_rubric_items i
    join public.assignment_questions q on q.id = i.assignment_question_id
    where i.id = p_rubric_item_id
      and q.assignment_id in (select id from public.assignments where teacher_id = private.current_teacher_id())
  )
$$;

create or replace function private.teacher_owns_submission_answer_rubric_mark(
  p_submission_answer_id uuid,
  p_rubric_item_id uuid
)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.submission_answers a
    join public.assignment_questions q on q.id = a.assignment_question_id
    join public.assignment_question_rubric_items i on i.id = p_rubric_item_id
      and i.assignment_question_id = a.assignment_question_id
    where a.id = p_submission_answer_id
      and q.assignment_id in (select id from public.assignments where teacher_id = private.current_teacher_id())
  )
$$;

create or replace function private.enforce_submission_answer_rubric_item_matches_question()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from public.submission_answers a
    join public.assignment_question_rubric_items i on i.id = new.rubric_item_id
      and i.assignment_question_id = a.assignment_question_id
    where a.id = new.submission_answer_id
  ) then
    raise exception 'rubric item must belong to the submission answer question' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger enforce_submission_answer_rubric_item_matches_question
  before insert or update of submission_answer_id, rubric_item_id on public.submission_answer_rubric_marks
  for each row execute function private.enforce_submission_answer_rubric_item_matches_question();

revoke all on function private.teacher_owns_rubric_item(uuid) from public, anon;
revoke all on function private.teacher_owns_submission_answer_rubric_mark(uuid, uuid) from public, anon;
revoke all on function private.enforce_submission_answer_rubric_item_matches_question() from public, anon;
grant execute on function private.teacher_owns_rubric_item(uuid) to authenticated, service_role;
grant execute on function private.teacher_owns_submission_answer_rubric_mark(uuid, uuid) to authenticated, service_role;

alter table public.assignment_question_rubric_items enable row level security;
alter table public.submission_answer_rubric_marks enable row level security;

revoke all on public.assignment_question_rubric_items from anon, authenticated;
revoke all on public.submission_answer_rubric_marks from anon, authenticated;
grant select, insert, update, delete on public.assignment_question_rubric_items to authenticated;
grant select, insert, delete on public.submission_answer_rubric_marks to authenticated;

create policy "teachers manage own assignment rubric items"
  on public.assignment_question_rubric_items
  for all to authenticated
  using (private.teacher_owns_rubric_item(id))
  with check (private.teacher_owns_rubric_item(id));

create policy "teachers manage own submission rubric marks"
  on public.submission_answer_rubric_marks
  for all to authenticated
  using (private.teacher_owns_submission_answer_rubric_mark(submission_answer_id, rubric_item_id))
  with check (private.teacher_owns_submission_answer_rubric_mark(submission_answer_id, rubric_item_id));

drop function if exists public.teacher_confirm_assignment_questions(uuid, jsonb, boolean);

create or replace function public.teacher_confirm_assignment_questions(
  p_assignment_id uuid,
  p_questions jsonb,
  p_acknowledge_paper_mismatch boolean default false
)
returns table (assignment_id uuid, status text, extraction_status text, total_max_marks integer, confirmed_question_count integer)
language plpgsql security definer set search_path = '' as $$
declare
  v_teacher_id uuid;
  v_row public.assignments%rowtype;
  v_elem jsonb;
  v_idx integer := 0;
  v_question_number text;
  v_question_text text;
  v_mark_scheme text;
  v_max_marks integer;
  v_is_selected boolean;
  v_selected_count integer := 0;
  v_total_marks integer := 0;
  v_seen_numbers text[] := '{}';
  v_context jsonb;
  v_question_id uuid;
  v_rubric_seq integer;
  v_rubric_line text;
  v_match text[];
  v_seeded_count integer;
begin
  v_teacher_id := private.current_teacher_id();
  if v_teacher_id is null then raise exception 'teacher is not authorized' using errcode = '42501'; end if;
  if not private.teacher_has_active_plan(v_teacher_id) then raise exception 'teacher plan is not active' using errcode = '42501'; end if;
  select * into v_row from public.assignments where id = p_assignment_id;
  if v_row.id is null or v_row.teacher_id <> v_teacher_id then raise exception 'assignment not found' using errcode = 'P0002'; end if;
  if exists (select 1 from public.assignment_deliveries where public.assignment_deliveries.assignment_id = p_assignment_id) then raise exception 'assignment already delivered' using errcode = 'P0001'; end if;
  if v_row.extraction_status not in ('extracted', 'confirmed') then raise exception 'assignment extraction is not ready for confirmation' using errcode = 'P0001'; end if;
  if not coalesce(p_acknowledge_paper_mismatch, false) and v_row.draft_extraction #>> '{match_assessment,status}' = 'needs_review' then raise exception 'paper mismatch not acknowledged' using errcode = 'P0001'; end if;
  if p_questions is null or jsonb_typeof(p_questions) <> 'array' or jsonb_array_length(p_questions) = 0 then raise exception 'questions payload is required' using errcode = '22023'; end if;

  for v_elem in select value from jsonb_array_elements(p_questions) as t(value) loop
    v_idx := v_idx + 1; v_question_number := btrim(coalesce(v_elem ->> 'question_number', '')); v_question_text := btrim(coalesce(v_elem ->> 'question_text', '')); v_mark_scheme := btrim(coalesce(v_elem ->> 'mark_scheme_text', '')); v_is_selected := coalesce((v_elem ->> 'is_selected')::boolean, false);
    begin v_max_marks := (v_elem ->> 'max_marks')::integer; exception when others then raise exception 'invalid max_marks' using errcode = '22023'; end;
    if v_max_marks is null or v_max_marks <= 0 then raise exception 'max_marks must be positive' using errcode = '22023'; end if;
    if v_is_selected then
      if v_question_number = '' or v_question_text = '' or v_mark_scheme = '' then raise exception 'selected questions require question_number, question_text, and mark_scheme_text' using errcode = '22023'; end if;
      if v_question_number = any (v_seen_numbers) then raise exception 'duplicate question_number among selected questions' using errcode = '22023'; end if;
      v_seen_numbers := array_append(v_seen_numbers, v_question_number); v_selected_count := v_selected_count + 1; v_total_marks := v_total_marks + v_max_marks;
    end if;
  end loop;
  if v_selected_count = 0 then raise exception 'at least one selected question is required' using errcode = '22023'; end if;

  delete from public.assignment_questions where public.assignment_questions.assignment_id = p_assignment_id;
  v_idx := 0;
  for v_elem in select value from jsonb_array_elements(p_questions) as t(value) loop
    v_idx := v_idx + 1; v_question_number := btrim(coalesce(v_elem ->> 'question_number', '')); v_question_text := btrim(coalesce(v_elem ->> 'question_text', '')); v_mark_scheme := btrim(coalesce(v_elem ->> 'mark_scheme_text', '')); v_is_selected := coalesce((v_elem ->> 'is_selected')::boolean, false); v_max_marks := (v_elem ->> 'max_marks')::integer;
    v_context := private.question_context_from_draft(v_row.draft_extraction, v_question_number, v_idx);
    insert into public.assignment_questions (assignment_id, question_number, display_order, max_marks, question_text, rubric_notes, question_context, is_selected, subpart_structure)
    values (p_assignment_id, v_question_number, v_idx, v_max_marks, nullif(v_question_text, ''), nullif(v_mark_scheme, ''), v_context, v_is_selected, '[]'::jsonb)
    returning id into v_question_id;
    if v_is_selected then
      v_rubric_seq := 0; v_seeded_count := 0;
      for v_rubric_line in select btrim(value) from regexp_split_to_table(v_mark_scheme, E'[\\r\\n]+') as value loop
        v_match := regexp_match(v_rubric_line, '^([MAB][0-9]+)\\s*[:\\-]?\\s*(.+?)(?:\\s*\\(([0-9]+)\\s*marks?\\))?\\s*$', 'i');
        if v_match is not null and btrim(v_match[2]) <> '' then
          v_rubric_seq := v_rubric_seq + 1; v_seeded_count := v_seeded_count + 1;
          insert into public.assignment_question_rubric_items (assignment_question_id, seq, label, points, mark_code, source)
          values (v_question_id, v_rubric_seq, btrim(v_match[2]), coalesce(nullif(v_match[3], '')::integer, 1), upper(v_match[1]), 'mark_scheme');
        end if;
      end loop;
      if v_seeded_count > 0 then
        update public.assignment_questions set scoring_method = 'positive' where id = v_question_id;
      else
        insert into public.assignment_question_rubric_items (assignment_question_id, seq, label, points, source) values
          (v_question_id, 1, 'Full marks', 0, 'mark_scheme'),
          (v_question_id, 2, 'Partial', -greatest(1, ceil(v_max_marks / 2.0)::integer), 'mark_scheme'),
          (v_question_id, 3, 'Zero', -v_max_marks, 'mark_scheme');
      end if;
    end if;
  end loop;
  update public.assignments set extraction_status = 'confirmed', status = 'ready', total_max_marks = v_total_marks where id = p_assignment_id returning * into v_row;
  return query select v_row.id, v_row.status, v_row.extraction_status, v_row.total_max_marks, v_selected_count;
end;
$$;

comment on function public.teacher_confirm_assignment_questions(uuid, jsonb, boolean) is
  'Confirms questions and atomically seeds editable rubric items from familiar M/A/B mark-scheme lines, with a generic fallback scaffold.';
revoke all on function public.teacher_confirm_assignment_questions(uuid, jsonb, boolean) from public, anon;
grant execute on function public.teacher_confirm_assignment_questions(uuid, jsonb, boolean) to authenticated;
