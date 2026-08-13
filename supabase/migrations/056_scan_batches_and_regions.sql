-- Gradescope P1.4: fixed-page-count class scans and reusable template regions.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('grading-scans', 'grading-scans', false, 104857600, array['application/pdf']::text[])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create table public.assignment_scan_regions (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.assignments(id) on delete cascade,
  assignment_question_id uuid references public.assignment_questions(id) on delete cascade,
  kind text not null check (kind in ('name', 'student_id', 'question')),
  page_number integer not null check (page_number > 0),
  x double precision not null check (x between 0 and 1),
  y double precision not null check (y between 0 and 1),
  width double precision not null check (width > 0 and x + width <= 1),
  height double precision not null check (height > 0 and y + height <= 1),
  created_at timestamptz not null default now(),
  unique nulls not distinct (assignment_id, kind, assignment_question_id)
);

create table public.grading_scan_batches (
  id uuid primary key default gen_random_uuid(),
  assignment_delivery_id uuid not null references public.assignment_deliveries(id) on delete cascade,
  teacher_id uuid not null references public.teachers(id),
  source_storage_path text not null unique,
  page_count integer not null check (page_count > 0),
  pages_per_student integer not null check (pages_per_student > 0),
  status text not null default 'split' check (status in ('split', 'failed')),
  created_at timestamptz not null default now()
);

create table public.grading_scan_batch_splits (
  id uuid primary key default gen_random_uuid(),
  scan_batch_id uuid not null references public.grading_scan_batches(id) on delete cascade,
  submission_id uuid not null references public.submissions(id) on delete cascade,
  student_id uuid not null references public.students(id),
  page_start integer not null check (page_start > 0),
  page_end integer not null check (page_end >= page_start),
  storage_path text not null unique,
  created_at timestamptz not null default now(),
  unique (scan_batch_id, student_id)
);

alter table public.assignment_scan_regions enable row level security;
alter table public.grading_scan_batches enable row level security;
alter table public.grading_scan_batch_splits enable row level security;

create policy "active teachers select own scan regions" on public.assignment_scan_regions for select to authenticated
using (private.current_teacher_id() is not null and private.teacher_has_active_plan(private.current_teacher_id()) and private.teacher_owns_assignment(assignment_id));
create policy "active teachers select own scan batches" on public.grading_scan_batches for select to authenticated
using (private.current_teacher_id() is not null and private.teacher_has_active_plan(private.current_teacher_id()) and teacher_id = private.current_teacher_id());
create policy "active teachers select own scan splits" on public.grading_scan_batch_splits for select to authenticated
using (private.current_teacher_id() is not null and private.teacher_has_active_plan(private.current_teacher_id()) and exists (
  select 1 from public.grading_scan_batches b where b.id = scan_batch_id and b.teacher_id = private.current_teacher_id()
));

create or replace function public.teacher_create_scan_batch(
  p_teacher_id uuid, p_delivery_id uuid, p_source_storage_path text,
  p_page_count integer, p_pages_per_student integer, p_splits jsonb
) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_batch_id uuid; v_split jsonb;
begin
  if not private.teacher_has_active_plan(p_teacher_id) then raise exception 'teacher plan is not active' using errcode = '42501'; end if;
  if not exists (select 1 from public.assignment_deliveries where id = p_delivery_id and teacher_id = p_teacher_id) then raise exception 'delivery not found' using errcode = 'P0002'; end if;
  if p_page_count <= 0 or p_pages_per_student <= 0 or jsonb_typeof(p_splits) <> 'array' then raise exception 'invalid scan batch' using errcode = '22023'; end if;
  insert into public.grading_scan_batches (assignment_delivery_id, teacher_id, source_storage_path, page_count, pages_per_student)
  values (p_delivery_id, p_teacher_id, p_source_storage_path, p_page_count, p_pages_per_student) returning id into v_batch_id;
  for v_split in select value from jsonb_array_elements(p_splits) loop
    if not exists (select 1 from public.submissions s where s.id = (v_split->>'submission_id')::uuid and s.student_id = (v_split->>'student_id')::uuid and s.assignment_delivery_id = p_delivery_id) then
      raise exception 'split does not belong to delivery' using errcode = '42501';
    end if;
    insert into public.grading_scan_batch_splits (scan_batch_id, submission_id, student_id, page_start, page_end, storage_path)
    values (v_batch_id, (v_split->>'submission_id')::uuid, (v_split->>'student_id')::uuid, (v_split->>'page_start')::integer, (v_split->>'page_end')::integer, v_split->>'storage_path');
  end loop;
  return v_batch_id;
end;
$$;

create or replace function public.teacher_replace_scan_regions(
  p_teacher_id uuid, p_assignment_id uuid, p_regions jsonb
) returns setof public.assignment_scan_regions language plpgsql security definer set search_path = '' as $$
declare v_region jsonb;
begin
  if not private.teacher_has_active_plan(p_teacher_id) then raise exception 'teacher plan is not active' using errcode = '42501'; end if;
  if not exists (select 1 from public.assignments where id = p_assignment_id and teacher_id = p_teacher_id) then raise exception 'assignment not found' using errcode = 'P0002'; end if;
  if jsonb_typeof(p_regions) <> 'array' then raise exception 'regions must be an array' using errcode = '22023'; end if;
  delete from public.assignment_scan_regions where assignment_id = p_assignment_id;
  for v_region in select value from jsonb_array_elements(p_regions) loop
    if v_region->>'kind' = 'question' and not exists (select 1 from public.assignment_questions where id = (v_region->>'assignment_question_id')::uuid and assignment_id = p_assignment_id) then
      raise exception 'question does not belong to assignment' using errcode = '42501';
    end if;
    insert into public.assignment_scan_regions (assignment_id, assignment_question_id, kind, page_number, x, y, width, height)
    values (p_assignment_id, nullif(v_region->>'assignment_question_id', '')::uuid, v_region->>'kind', (v_region->>'page_number')::integer, (v_region->>'x')::double precision, (v_region->>'y')::double precision, (v_region->>'width')::double precision, (v_region->>'height')::double precision);
  end loop;
  return query select * from public.assignment_scan_regions where assignment_id = p_assignment_id order by page_number, kind;
end;
$$;

revoke all on function public.teacher_create_scan_batch(uuid, uuid, text, integer, integer, jsonb) from public, anon, authenticated;
revoke all on function public.teacher_replace_scan_regions(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.teacher_create_scan_batch(uuid, uuid, text, integer, integer, jsonb) to service_role;
grant execute on function public.teacher_replace_scan_regions(uuid, uuid, jsonb) to service_role;
