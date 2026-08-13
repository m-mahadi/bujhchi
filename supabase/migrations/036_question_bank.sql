-- Block: question-bank teacher assignment flow (V1)
-- Admin-owned question bank: topics + questions index (synced from the
-- bujhchi-qp pipeline output) + per-teacher usage for repeat-avoidance.
-- Raw assets (question.pdf / mark-scheme.pdf) live in Storage; the app runtime
-- reads ONLY these Postgres tables. Teachers never upload QP/MS in this flow.
--
-- RLS stance:
--   * topics: teacher + admin SELECT. No client writes.
--   * questions: teacher + admin SELECT (mark_scheme_text is teacher-only by
--     virtue of NO student policy existing — students must never read any
--     column of this table; their content comes from frozen
--     assignment/delivery snapshots only).
--   * usage: teacher SELECT own rows. Writes are service-only.

begin;

create table public.question_bank_topics (
  id uuid primary key default gen_random_uuid(),
  board text not null,
  subject text not null,
  spec_code text not null default '',
  topic_number integer not null,
  topic_slug text not null,
  topic_name text not null,
  status text not null default 'active' check (status in ('active', 'disabled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (board, subject, spec_code, topic_number)
);

create table public.question_bank_questions (
  id uuid primary key default gen_random_uuid(),
  topic_id uuid not null references public.question_bank_topics(id) on delete restrict,
  board text not null,
  subject text not null,
  question_text text not null,
  mark_scheme_text text,
  max_marks integer check (max_marks is null or max_marks > 0),
  question_storage_path text,
  mark_scheme_storage_path text,
  source_meta jsonb not null default '{}'::jsonb,
  source_key text not null,
  status text not null default 'active' check (status in ('active', 'disabled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (source_key)
);

comment on column public.question_bank_questions.source_key is
  'Stable import identity: bundle path relative to syllabus-topics in bujhchi-qp; re-imports upsert on this.';

create index question_bank_questions_topic_status_idx
  on public.question_bank_questions (topic_id, status);
create index question_bank_topics_subject_idx
  on public.question_bank_topics (board, subject, status);

create table public.teacher_question_usage (
  teacher_id uuid not null references public.teachers(id) on delete cascade,
  question_bank_question_id uuid not null references public.question_bank_questions(id) on delete cascade,
  first_assigned_at timestamptz not null default now(),
  last_assigned_at timestamptz not null default now(),
  assignment_count integer not null default 1 check (assignment_count > 0),
  primary key (teacher_id, question_bank_question_id)
);

create index teacher_question_usage_question_idx
  on public.teacher_question_usage (question_bank_question_id);

-- updated_at maintenance (reuses the shared trigger fn from 001)
create trigger set_question_bank_topics_updated_at
  before update on public.question_bank_topics
  for each row execute function public.set_updated_at();
create trigger set_question_bank_questions_updated_at
  before update on public.question_bank_questions
  for each row execute function public.set_updated_at();

-- RLS
alter table public.question_bank_topics enable row level security;
alter table public.question_bank_questions enable row level security;
alter table public.teacher_question_usage enable row level security;

create policy question_bank_topics_teacher_read on public.question_bank_topics
  for select to authenticated
  using (private.current_teacher_id() is not null or private.is_admin());

create policy question_bank_questions_teacher_read on public.question_bank_questions
  for select to authenticated
  using (private.current_teacher_id() is not null or private.is_admin());

create policy teacher_question_usage_own_read on public.teacher_question_usage
  for select to authenticated
  using (teacher_id = private.current_teacher_id() or private.is_admin());

-- No INSERT/UPDATE/DELETE policies for any client role: all writes go through
-- the service role (import script + confirm-time usage upsert).

-- Service-only atomic usage bump for confirm time.
create function public.record_teacher_question_usage(
  p_teacher_id uuid,
  p_question_ids uuid[]
) returns void
language plpgsql
security definer
set search_path = public, private
as $$
begin
  if current_setting('request.jwt.claims', true) is not null
     and coalesce(current_setting('request.jwt.claims', true)::jsonb ->> 'role', '') not in ('service_role') then
    raise exception 'service role required' using errcode = 'P4001';
  end if;
  insert into public.teacher_question_usage (teacher_id, question_bank_question_id)
  select p_teacher_id, q_id from unnest(p_question_ids) as q_id
  on conflict (teacher_id, question_bank_question_id)
  do update set last_assigned_at = now(),
                assignment_count = public.teacher_question_usage.assignment_count + 1;
end;
$$;

revoke all on function public.record_teacher_question_usage(uuid, uuid[]) from public;
revoke all on function public.record_teacher_question_usage(uuid, uuid[]) from anon, authenticated;

commit;
