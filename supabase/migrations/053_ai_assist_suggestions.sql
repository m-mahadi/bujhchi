-- Gradescope P1.1: private AI-assist suggestions and exact-answer groups.
-- Suggestions never alter marks; only the explicit teacher confirm RPC does.

create table public.grading_answer_groups (
  id uuid primary key default gen_random_uuid(),
  assignment_question_id uuid not null references public.assignment_questions(id) on delete cascade,
  teacher_id uuid not null references public.teachers(id) on delete cascade,
  name text not null,
  answer_signature text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (assignment_question_id, answer_signature),
  check (length(btrim(name)) between 1 and 120),
  check (answer_signature ~ '^[0-9a-f]{64}$')
);

create table public.grading_answer_group_members (
  group_id uuid not null references public.grading_answer_groups(id) on delete cascade,
  submission_answer_id uuid primary key references public.submission_answers(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.submission_answer_grading_suggestions (
  submission_answer_id uuid primary key references public.submission_answers(id) on delete cascade,
  teacher_id uuid not null references public.teachers(id) on delete cascade,
  group_id uuid references public.grading_answer_groups(id) on delete set null,
  suggested_rubric_item_ids uuid[] not null default '{}',
  suggested_marks integer not null,
  teacher_feedback text not null default '',
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'dismissed')),
  prompt_version text not null,
  model_id text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  confirmed_at timestamptz,
  check (suggested_marks >= 0)
);

alter table public.grading_answer_groups enable row level security;
alter table public.grading_answer_group_members enable row level security;
alter table public.submission_answer_grading_suggestions enable row level security;
revoke all on public.grading_answer_groups from public, anon, authenticated;
revoke all on public.grading_answer_group_members from public, anon, authenticated;
revoke all on public.submission_answer_grading_suggestions from public, anon, authenticated;

select pgmq.create('ai_assist_grading_jobs');

create or replace function public.load_ai_assist_grading_context(p_answer_upload_id uuid)
returns table (
  actionable boolean,
  submission_answer_id uuid,
  assignment_question_id uuid,
  question_text text,
  question_max_marks integer,
  mark_scheme_text text,
  scoring_method text,
  score_ceiling boolean,
  score_floor boolean,
  rubric_items jsonb,
  image_paths jsonb
)
language plpgsql security definer set search_path = '' as $$
declare
  v_live record;
  v_answer public.submission_answers%rowtype;
  v_question public.assignment_questions%rowtype;
  v_mode text;
begin
  select * into v_live from public.load_live_grading_context(p_answer_upload_id);
  if v_live is null or v_live.actionable is distinct from true then
    actionable := false; return next; return;
  end if;

  select sa.* into v_answer
    from public.answer_uploads au
    join public.submission_answers sa on sa.id = au.submission_answer_id
   where au.id = p_answer_upload_id;
  select * into v_question from public.assignment_questions where id = v_answer.assignment_question_id;
  select grading_mode into v_mode from public.assignments where id = v_question.assignment_id;
  if v_mode <> 'ai_assist' then actionable := false; return next; return; end if;

  actionable := true;
  submission_answer_id := v_answer.id;
  assignment_question_id := v_question.id;
  question_text := v_live.question_text;
  question_max_marks := v_live.question_max_marks;
  mark_scheme_text := v_live.mark_scheme_text;
  scoring_method := v_question.scoring_method;
  score_ceiling := v_question.score_ceiling;
  score_floor := v_question.score_floor;
  select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'points', i.points, 'seq', i.seq) order by i.seq), '[]'::jsonb)
    into rubric_items from public.assignment_question_rubric_items i
   where i.assignment_question_id = v_question.id;
  image_paths := v_live.image_paths;
  return next;
end;
$$;

create or replace function public.enqueue_ai_assist_grading_job(p_answer_upload_id uuid)
returns table (enqueued boolean, reason text)
language plpgsql security definer set search_path = '' as $$
declare v_context record;
begin
  select * into v_context from public.load_ai_assist_grading_context(p_answer_upload_id);
  if v_context is null or v_context.actionable is distinct from true then
    enqueued := false; reason := 'not_actionable'; return next; return;
  end if;
  perform pgmq.send('ai_assist_grading_jobs', jsonb_build_object(
    'job_type', 'suggest_assignment_answer',
    'answer_upload_id', p_answer_upload_id,
    'submission_answer_id', v_context.submission_answer_id
  ));
  enqueued := true; reason := 'ok'; return next;
end;
$$;

create or replace function public.complete_ai_assist_grading_suggestion(
  p_answer_upload_id uuid,
  p_suggested_rubric_item_ids jsonb,
  p_suggested_marks integer,
  p_teacher_feedback text,
  p_answer_signature text,
  p_prompt_version text,
  p_model_id text
) returns table (outcome text, group_id uuid, submission_answer_id uuid)
language plpgsql security definer set search_path = '' as $$
declare
  v_context record;
  v_ids uuid[];
  v_group_id uuid;
begin
  perform private.lock_assignment_delivery((
    select s.assignment_delivery_id from public.answer_uploads au
    join public.submission_answers sa on sa.id = au.submission_answer_id
    join public.submissions s on s.id = sa.submission_id where au.id = p_answer_upload_id
  ));
  select * into v_context from public.load_ai_assist_grading_context(p_answer_upload_id);
  if v_context is null or v_context.actionable is distinct from true then
    outcome := 'not_actionable'; return next; return;
  end if;
  if p_answer_signature !~ '^[0-9a-f]{64}$' then raise exception 'invalid answer signature' using errcode = '22023'; end if;
  v_ids := array(select value::uuid from jsonb_array_elements_text(coalesce(p_suggested_rubric_item_ids, '[]'::jsonb)));
  if exists (select 1 from unnest(v_ids) id where not exists (
    select 1 from public.assignment_question_rubric_items i where i.id = id and i.assignment_question_id = v_context.assignment_question_id
  )) then raise exception 'invalid suggested rubric item' using errcode = '22023'; end if;

  insert into public.grading_answer_groups (assignment_question_id, teacher_id, name, answer_signature)
  select v_context.assignment_question_id, sa.teacher_id, 'Answer group', p_answer_signature
    from public.submission_answers sa where sa.id = v_context.submission_answer_id
  on conflict (assignment_question_id, answer_signature) do update set updated_at = now()
  returning id into v_group_id;

  insert into public.grading_answer_group_members (group_id, submission_answer_id)
  values (v_group_id, v_context.submission_answer_id)
  on conflict on constraint grading_answer_group_members_pkey do update set group_id = excluded.group_id;

  insert into public.submission_answer_grading_suggestions (
    submission_answer_id, teacher_id, group_id, suggested_rubric_item_ids,
    suggested_marks, teacher_feedback, status, prompt_version, model_id
  ) select v_context.submission_answer_id, sa.teacher_id, v_group_id, v_ids,
           greatest(0, least(p_suggested_marks, sa.max_marks)), coalesce(p_teacher_feedback, ''),
           'pending', p_prompt_version, p_model_id
      from public.submission_answers sa where sa.id = v_context.submission_answer_id
  on conflict on constraint submission_answer_grading_suggestions_pkey do update set
    group_id = excluded.group_id,
    suggested_rubric_item_ids = excluded.suggested_rubric_item_ids,
    suggested_marks = excluded.suggested_marks,
    teacher_feedback = excluded.teacher_feedback,
    status = 'pending', prompt_version = excluded.prompt_version,
    model_id = excluded.model_id, updated_at = now(), confirmed_at = null;

  outcome := 'suggestion_written'; group_id := v_group_id;
  submission_answer_id := v_context.submission_answer_id; return next;
end;
$$;

create or replace function public.teacher_confirm_answer_suggestion(p_teacher_id uuid, p_answer_id uuid)
returns public.submission_answers
language plpgsql security definer set search_path = '' as $$
declare v_suggestion public.submission_answer_grading_suggestions%rowtype; v_answer public.submission_answers%rowtype;
begin
  perform private.assert_teacher_owns_answer(p_teacher_id, p_answer_id);
  select * into v_suggestion from public.submission_answer_grading_suggestions
   where submission_answer_id = p_answer_id and teacher_id = p_teacher_id and status = 'pending' for update;
  if v_suggestion.submission_answer_id is null then raise exception 'suggestion not found' using errcode = 'P0002'; end if;
  delete from public.submission_answer_rubric_marks where submission_answer_id = p_answer_id;
  insert into public.submission_answer_rubric_marks (submission_answer_id, rubric_item_id)
  select p_answer_id, unnest(v_suggestion.suggested_rubric_item_ids);
  v_answer := private.recompute_rubric_answer(p_answer_id);
  update public.submission_answer_grading_suggestions set status = 'confirmed', confirmed_at = now(), updated_at = now()
   where submission_answer_id = p_answer_id;
  return v_answer;
end;
$$;

create or replace function public.teacher_rename_answer_group(p_teacher_id uuid, p_group_id uuid, p_name text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.teacher_has_active_plan(p_teacher_id) then raise exception 'teacher plan is not active' using errcode = '42501'; end if;
  update public.grading_answer_groups set name = btrim(p_name), updated_at = now()
   where id = p_group_id and teacher_id = p_teacher_id;
  if not found then raise exception 'group not found' using errcode = 'P0002'; end if;
end;
$$;

create or replace function public.teacher_merge_answer_groups(p_teacher_id uuid, p_target_group_id uuid, p_source_group_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_target_group_id = p_source_group_id then return; end if;
  if not private.teacher_has_active_plan(p_teacher_id) or not exists (
    select 1 from public.grading_answer_groups t join public.grading_answer_groups s
      on s.id = p_source_group_id and s.teacher_id = p_teacher_id
     where t.id = p_target_group_id and t.teacher_id = p_teacher_id
       and t.assignment_question_id = s.assignment_question_id
  ) then raise exception 'group not found' using errcode = 'P0002'; end if;
  update public.grading_answer_group_members set group_id = p_target_group_id where group_id = p_source_group_id;
  update public.submission_answer_grading_suggestions set group_id = p_target_group_id where group_id = p_source_group_id;
  delete from public.grading_answer_groups where id = p_source_group_id;
end;
$$;

create or replace function public.teacher_ungroup_answer(p_teacher_id uuid, p_answer_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_group_id uuid;
begin
  perform private.assert_teacher_owns_answer(p_teacher_id, p_answer_id);
  delete from public.grading_answer_group_members where submission_answer_id = p_answer_id returning group_id into v_group_id;
  update public.submission_answer_grading_suggestions set group_id = null, updated_at = now() where submission_answer_id = p_answer_id;
  if v_group_id is not null and not exists (select 1 from public.grading_answer_group_members where group_id = v_group_id) then
    delete from public.grading_answer_groups where id = v_group_id;
  end if;
end;
$$;

revoke all on function public.load_ai_assist_grading_context(uuid) from public, anon, authenticated;
revoke all on function public.enqueue_ai_assist_grading_job(uuid) from public, anon, authenticated;
revoke all on function public.complete_ai_assist_grading_suggestion(uuid, jsonb, integer, text, text, text, text) from public, anon, authenticated;
revoke all on function public.teacher_confirm_answer_suggestion(uuid, uuid) from public, anon, authenticated;
revoke all on function public.teacher_rename_answer_group(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.teacher_merge_answer_groups(uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function public.teacher_ungroup_answer(uuid, uuid) from public, anon, authenticated;
grant execute on function public.load_ai_assist_grading_context(uuid) to service_role;
grant execute on function public.enqueue_ai_assist_grading_job(uuid) to service_role;
grant execute on function public.complete_ai_assist_grading_suggestion(uuid, jsonb, integer, text, text, text, text) to service_role;
grant execute on function public.teacher_confirm_answer_suggestion(uuid, uuid) to service_role;
grant execute on function public.teacher_rename_answer_group(uuid, uuid, text) to service_role;
grant execute on function public.teacher_merge_answer_groups(uuid, uuid, uuid) to service_role;
grant execute on function public.teacher_ungroup_answer(uuid, uuid) to service_role;
