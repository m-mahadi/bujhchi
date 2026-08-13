-- 018_assignment_create_material.sql
-- Block 19: Private assignment-material buckets, nullable storage paths, teacher create/record RPCs.

alter table public.assignments
  alter column qp_storage_path drop not null,
  alter column ms_storage_path drop not null;

comment on column public.assignments.qp_storage_path is
  'Supabase Storage object key for uploaded question paper PDF. NULL until Block 19 upload-material.';
comment on column public.assignments.ms_storage_path is
  'Supabase Storage object key for uploaded mark scheme PDF. NULL until Block 19 upload-material.';

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  (
    'assignment-question-papers',
    'assignment-question-papers',
    false,
    20971520,
    array['application/pdf']::text[]
  ),
  (
    'assignment-mark-schemes',
    'assignment-mark-schemes',
    false,
    20971520,
    array['application/pdf']::text[]
  )
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create or replace function public.teacher_create_assignment(
  p_title text,
  p_subject text,
  p_description text default null
)
returns table (
  assignment_id uuid,
  title text,
  status text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_teacher_id uuid;
  v_row public.assignments%rowtype;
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

  insert into public.assignments (
    teacher_id,
    title,
    subject,
    description,
    status,
    extraction_status
  )
  values (
    v_teacher_id,
    p_title,
    p_subject,
    p_description,
    'draft',
    'pending'
  )
  returning *
  into v_row;

  return query
  select v_row.id, v_row.title, v_row.status;
end;
$$;

comment on function public.teacher_create_assignment(text, text, text) is
  'Creates a draft assignment for the authenticated active-plan teacher. Storage paths remain NULL until upload-material.';

create or replace function public.teacher_record_assignment_material(
  p_assignment_id uuid,
  p_file_kind text,
  p_storage_path text
)
returns table (
  assignment_id uuid,
  file_kind text,
  storage_path text,
  status text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_teacher_id uuid;
  v_row public.assignments%rowtype;
  v_expected_prefix text;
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

  if p_file_kind not in ('question_paper', 'mark_scheme') then
    raise exception 'invalid file_kind'
      using errcode = '22023';
  end if;

  v_expected_prefix :=
    'teachers/' || v_teacher_id::text || '/assignments/' || p_assignment_id::text || '/';

  if p_storage_path is null
     or left(p_storage_path, length(v_expected_prefix)) <> v_expected_prefix then
    raise exception 'storage path prefix mismatch'
      using errcode = '42501';
  end if;

  select a.*
  into v_row
  from public.assignments as a
  where a.id = p_assignment_id
    and a.teacher_id = v_teacher_id
  for update;

  if not found then
    raise exception 'assignment not found'
      using errcode = '42501';
  end if;

  if p_file_kind = 'question_paper' then
    update public.assignments as a
    set qp_storage_path = p_storage_path,
        updated_at = now()
    where a.id = p_assignment_id;
  else
    update public.assignments as a
    set ms_storage_path = p_storage_path,
        updated_at = now()
    where a.id = p_assignment_id;
  end if;

  return query
  select p_assignment_id, p_file_kind, p_storage_path, 'uploaded'::text;
end;
$$;

comment on function public.teacher_record_assignment_material(uuid, text, text) is
  'Records a server-derived storage path on an owned draft assignment before signed upload.';

revoke all on function public.teacher_create_assignment(text, text, text) from public, anon;
revoke all on function public.teacher_record_assignment_material(uuid, text, text) from public, anon;

grant execute on function public.teacher_create_assignment(text, text, text) to authenticated, service_role;
grant execute on function public.teacher_record_assignment_material(uuid, text, text) to authenticated, service_role;
