-- 010_rls_classroom.sql
-- Block 10: RLS policies for classroom tables and controlled enrollment response RPC.

create or replace function private.teacher_owns_batch(p_batch_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.batches
    where public.batches.id = p_batch_id
      and public.batches.teacher_id = (select private.current_teacher_id())
  )
$$;

comment on function private.teacher_owns_batch(uuid) is
  'True when the authenticated active teacher owns the given batch.';

create or replace function private.student_is_or_was_in_batch(
  p_student_id uuid,
  p_batch_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_student_id is not null
    and exists (
      select 1
      from public.enrollments
      where public.enrollments.student_id = p_student_id
        and public.enrollments.batch_id = p_batch_id
        and public.enrollments.joined_at is not null
        and (
          public.enrollments.status in ('active', 'left')
          or (
            public.enrollments.status = 'removed'
            and public.enrollments.with_access_revoked = false
          )
        )
    )
$$;

comment on function private.student_is_or_was_in_batch(uuid, uuid) is
  'True for accepted classroom relationships that still allow student-side historical batch access.';

create or replace function private.batch_is_active(p_batch_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.batches
    where public.batches.id = p_batch_id
      and public.batches.status = 'active'
  )
$$;

comment on function private.batch_is_active(uuid) is
  'True when the target batch is active. Used by enrollment insert policy before the student can read the batch row.';

revoke all on function private.teacher_owns_batch(uuid) from public, anon;
revoke all on function private.student_is_or_was_in_batch(uuid, uuid) from public, anon;
revoke all on function private.batch_is_active(uuid) from public, anon;
grant execute on function private.teacher_owns_batch(uuid) to authenticated, service_role;
grant execute on function private.student_is_or_was_in_batch(uuid, uuid) to authenticated, service_role;
grant execute on function private.batch_is_active(uuid) to authenticated, service_role;

alter table public.batches enable row level security;
alter table public.enrollments enable row level security;

revoke all on public.batches from anon, authenticated;
revoke all on public.enrollments from anon, authenticated;

grant select, insert, update on public.batches to authenticated;
grant select, insert on public.enrollments to authenticated;

drop policy if exists "teachers students and admins select authorized batches" on public.batches;
create policy "teachers students and admins select authorized batches"
  on public.batches
  for select
  to authenticated
  using (
    teacher_id = (select private.current_teacher_id())
    or (select private.student_is_or_was_in_batch((select private.current_student_id()), id))
    or (select private.is_admin())
  );

drop policy if exists "active plan teachers insert own batches" on public.batches;
create policy "active plan teachers insert own batches"
  on public.batches
  for insert
  to authenticated
  with check (
    teacher_id = (select private.current_teacher_id())
    and status = 'active'
    and (select private.teacher_has_active_plan(teacher_id))
  );

drop policy if exists "active plan teachers update own batches" on public.batches;
create policy "active plan teachers update own batches"
  on public.batches
  for update
  to authenticated
  using (
    teacher_id = (select private.current_teacher_id())
    and (select private.teacher_has_active_plan(teacher_id))
  )
  with check (
    teacher_id = (select private.current_teacher_id())
    and (select private.teacher_has_active_plan(teacher_id))
  );

drop policy if exists "teachers students and admins select authorized enrollments" on public.enrollments;
create policy "teachers students and admins select authorized enrollments"
  on public.enrollments
  for select
  to authenticated
  using (
    (select private.teacher_owns_batch(batch_id))
    or student_id = (select private.current_student_id())
    or (select private.is_admin())
  );

drop policy if exists "students insert own requested enrollment for active batch" on public.enrollments;
create policy "students insert own requested enrollment for active batch"
  on public.enrollments
  for insert
  to authenticated
  with check (
    student_id = (select private.current_student_id())
    and status = 'requested'
    and (select private.batch_is_active(batch_id))
  );

create or replace function public.teacher_set_enrollment_status(
  p_enrollment_id uuid,
  p_status text
)
returns public.enrollments
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_teacher_id uuid;
  v_enrollment public.enrollments%rowtype;
  v_now timestamptz := now();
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

  if p_status is null or p_status not in ('active', 'rejected') then
    raise exception 'unsupported enrollment status: %', p_status
      using errcode = '22023';
  end if;

  select e.*
  into v_enrollment
  from public.enrollments as e
  join public.batches as b
    on b.id = e.batch_id
  where e.id = p_enrollment_id
    and b.teacher_id = v_teacher_id
    and b.status = 'active'
  for update of e;

  if not found then
    raise exception 'teacher is not authorized for this enrollment'
      using errcode = '42501';
  end if;

  if v_enrollment.status <> 'requested' then
    raise exception 'only requested enrollments can be answered'
      using errcode = '22023';
  end if;

  if p_status = 'active' then
    update public.enrollments
    set status = 'active',
        responded_at = v_now,
        joined_at = coalesce(public.enrollments.joined_at, v_now),
        last_activated_at = v_now,
        rejected_at = null
    where public.enrollments.id = p_enrollment_id
    returning *
    into v_enrollment;
  else
    update public.enrollments
    set status = 'rejected',
        responded_at = v_now,
        rejected_at = v_now
    where public.enrollments.id = p_enrollment_id
    returning *
    into v_enrollment;
  end if;

  return v_enrollment;
end;
$$;

comment on function public.teacher_set_enrollment_status(uuid, text) is
  'Teacher-owned accept/reject RPC for requested enrollments. It intentionally does not backfill submissions; Block 18 owns late-join backfill with delivery locking.';

revoke all on function public.teacher_set_enrollment_status(uuid, text) from public, anon;
grant execute on function public.teacher_set_enrollment_status(uuid, text) to authenticated, service_role;
