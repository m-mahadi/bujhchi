-- 016_enrollment_join_respond_rpc.sql
-- Block 17: Student join-by-code and teacher accept/reject with enrollment_events enqueue.

create or replace function public.student_join_batch_by_code(p_join_code text)
returns table (
  outcome text,
  enrollment_id uuid,
  batch_name text,
  teacher_name text,
  status text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_student_id uuid;
  v_batch public.batches%rowtype;
  v_teacher_name text;
  v_enrollment public.enrollments%rowtype;
  v_now timestamptz := now();
begin
  v_student_id := private.current_student_id();

  if v_student_id is null then
    raise exception 'student is not authorized'
      using errcode = '42501';
  end if;

  select b.*
  into v_batch
  from public.batches as b
  where b.join_code = p_join_code
    and b.status = 'active';

  if not found then
    insert into public.admin_audit_logs (
      admin_user_id,
      action_type,
      target_entity_type,
      metadata
    )
    values (
      null,
      'enrollment_join_invalid_code',
      'enrollment_join',
      jsonb_build_object(
        'student_id', v_student_id,
        'attempted_code_sha256', encode(extensions.digest(p_join_code, 'sha256'), 'hex')
      )
    );

    return query
    select
      'invalid_code'::text,
      null::uuid,
      null::text,
      null::text,
      null::text;
    return;
  end if;

  select t.full_name
  into v_teacher_name
  from public.teachers as t
  where t.id = v_batch.teacher_id;

  select e.*
  into v_enrollment
  from public.enrollments as e
  where e.student_id = v_student_id
    and e.batch_id = v_batch.id
  for update;

  if not found then
    insert into public.enrollments (
      student_id,
      batch_id,
      status,
      requested_at
    )
    values (
      v_student_id,
      v_batch.id,
      'requested',
      v_now
    )
    on conflict (student_id, batch_id) do nothing
    returning *
    into v_enrollment;

    if found then
      return query
      select
        'joined'::text,
        v_enrollment.id,
        v_batch.name,
        v_teacher_name,
        v_enrollment.status;
      return;
    end if;

    select e.*
    into v_enrollment
    from public.enrollments as e
    where e.student_id = v_student_id
      and e.batch_id = v_batch.id
    for update;
  end if;

  if v_enrollment.status = 'requested' then
    return query
    select
      'already_requested'::text,
      v_enrollment.id,
      v_batch.name,
      v_teacher_name,
      v_enrollment.status;
    return;
  end if;

  if v_enrollment.status = 'rejected' then
    update public.enrollments as e
    set status = 'requested',
        requested_at = v_now,
        responded_at = null,
        rejected_at = null
    where e.id = v_enrollment.id
    returning *
    into v_enrollment;

    return query
    select
      'reapplied'::text,
      v_enrollment.id,
      v_batch.name,
      v_teacher_name,
      v_enrollment.status;
    return;
  end if;

  if v_enrollment.status = 'left' then
    update public.enrollments as e
    set status = 'requested',
        requested_at = v_now,
        left_at = null
    where e.id = v_enrollment.id
    returning *
    into v_enrollment;

    return query
    select
      'reapplied'::text,
      v_enrollment.id,
      v_batch.name,
      v_teacher_name,
      v_enrollment.status;
    return;
  end if;

  if v_enrollment.status = 'active' then
    return query
    select
      'already_active'::text,
      v_enrollment.id,
      v_batch.name,
      v_teacher_name,
      v_enrollment.status;
    return;
  end if;

  return query
  select
    'removed'::text,
    v_enrollment.id,
    v_batch.name,
    v_teacher_name,
    v_enrollment.status;
end;
$$;

comment on function public.student_join_batch_by_code(text) is
  'Student-owned join-by-code RPC. Upserts or reactivates the single enrollment row; audits invalid codes with a hash only.';

revoke all on function public.student_join_batch_by_code(text) from public, anon;
grant execute on function public.student_join_batch_by_code(text) to authenticated, service_role;

create or replace function public.teacher_respond_to_enrollment(
  p_enrollment_id uuid,
  p_action text
)
returns table (
  enrollment_id uuid,
  status text,
  student_name text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_teacher_id uuid;
  v_enrollment public.enrollments%rowtype;
  v_student_name text;
  v_now timestamptz := now();
  v_activated_at timestamptz;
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

  if p_action is null or p_action not in ('accept', 'reject') then
    raise exception 'unsupported enrollment action: %', p_action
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

  select s.full_name
  into v_student_name
  from public.students as s
  where s.id = v_enrollment.student_id;

  if p_action = 'accept' then
    if v_enrollment.status = 'requested' then
      v_activated_at := v_now;

      update public.enrollments as e
      set status = 'active',
          responded_at = v_now,
          joined_at = coalesce(e.joined_at, v_now),
          last_activated_at = v_activated_at,
          rejected_at = null
      where e.id = p_enrollment_id
      returning *
      into v_enrollment;

      perform pgmq.send(
        'enrollment_events',
        jsonb_build_object(
          'enrollment_id', v_enrollment.id,
          'student_id', v_enrollment.student_id,
          'batch_id', v_enrollment.batch_id,
          'activated_at', v_activated_at
        )
      );
    elsif v_enrollment.status = 'active' then
      null;
    else
      raise exception 'only requested enrollments can be answered'
        using errcode = '22023';
    end if;
  elsif v_enrollment.status = 'requested' then
    update public.enrollments as e
    set status = 'rejected',
        responded_at = v_now,
        rejected_at = v_now
    where e.id = p_enrollment_id
    returning *
    into v_enrollment;
  elsif v_enrollment.status = 'rejected' then
    null;
  else
    raise exception 'only requested enrollments can be answered'
      using errcode = '22023';
  end if;

  return query
  select
    v_enrollment.id,
    v_enrollment.status,
    v_student_name;
end;
$$;

comment on function public.teacher_respond_to_enrollment(uuid, text) is
  'Teacher-owned accept/reject RPC with idempotent replay and atomic EnrollmentActivatedEvent enqueue on accept.';

revoke all on function public.teacher_respond_to_enrollment(uuid, text) from public, anon;
grant execute on function public.teacher_respond_to_enrollment(uuid, text) to authenticated, service_role;
