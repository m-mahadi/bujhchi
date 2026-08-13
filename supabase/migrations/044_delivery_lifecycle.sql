-- 044_delivery_lifecycle.sql
-- Delivery lifecycle polish: teacher cancel + deadline edit.
--
-- New SQLSTATEs:
--   P0501 DELIVERY_NOT_FOUND
--   P0502 DELIVERY_NOT_PUBLISHED
--   P0503 DELIVERY_DEADLINE_NOT_FUTURE
--
-- Cancelling a delivery only changes the delivery lifecycle state. Existing
-- submissions, answers, grades, and credit charges are left untouched: already
-- graded live answers stay graded and charged. Cancelled deliveries are inert:
-- auto_close_overdue_deliveries only touches published deliveries, and
-- start_batch_processing_run only starts from closed deliveries.

alter table public.assignment_deliveries
  add column if not exists cancelled_at timestamptz;

comment on column public.assignment_deliveries.cancelled_at is
  'When the owning teacher cancelled a still-published delivery. Submissions and grades are preserved.';

alter table public.assignment_deliveries
  drop constraint if exists assignment_deliveries_status_check;

alter table public.assignment_deliveries
  add constraint assignment_deliveries_status_check
    check (status in ('draft', 'published', 'closed', 'held', 'processing', 'completed', 'failed', 'cancelled'));

alter table public.assignment_deliveries
  add constraint assignment_deliveries_cancelled_requires_cancelled_at
    check (status <> 'cancelled' or cancelled_at is not null);

create or replace function private.student_can_read_delivery(p_delivery_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.submissions
    join public.assignment_deliveries
      on public.assignment_deliveries.id = public.submissions.assignment_delivery_id
    where public.submissions.assignment_delivery_id = p_delivery_id
      and public.submissions.student_id = (select private.current_student_id())
      and public.assignment_deliveries.status <> 'cancelled'
  )
$$;

comment on function private.student_can_read_delivery(uuid) is
  'True when the current active student has a backend-created submission row for the delivery and the delivery was not cancelled.';

create or replace function public.teacher_cancel_assignment_delivery(
  p_delivery_id uuid
)
returns table (
  delivery_id uuid,
  status text,
  deadline timestamptz,
  cancelled_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_teacher_id uuid;
  v_delivery public.assignment_deliveries%rowtype;
  v_cancelled_at timestamptz;
begin
  perform set_config('lock_timeout', '5s', true);

  v_teacher_id := private.current_teacher_id();
  if v_teacher_id is null then
    raise exception 'teacher is not authorized'
      using errcode = '42501';
  end if;

  if not private.teacher_has_active_plan(v_teacher_id) then
    raise exception 'teacher plan is not active'
      using errcode = '42501';
  end if;

  perform private.lock_assignment_delivery(p_delivery_id);

  select *
    into v_delivery
    from public.assignment_deliveries
   where public.assignment_deliveries.id = p_delivery_id
   for update;

  if not found or v_delivery.teacher_id <> v_teacher_id then
    raise exception 'DELIVERY_NOT_FOUND'
      using errcode = 'P0501';
  end if;

  if v_delivery.status <> 'published' then
    raise exception 'DELIVERY_NOT_PUBLISHED'
      using errcode = 'P0502';
  end if;

  v_cancelled_at := now();

  update public.assignment_deliveries
     set status = 'cancelled',
         cancelled_at = v_cancelled_at
   where public.assignment_deliveries.id = p_delivery_id;

  delivery_id := p_delivery_id;
  status := 'cancelled';
  deadline := v_delivery.deadline;
  cancelled_at := v_cancelled_at;
  return next;
end;
$$;

create or replace function public.teacher_update_delivery_deadline(
  p_delivery_id uuid,
  p_deadline timestamptz
)
returns table (
  delivery_id uuid,
  status text,
  deadline timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_teacher_id uuid;
  v_delivery public.assignment_deliveries%rowtype;
begin
  perform set_config('lock_timeout', '5s', true);

  v_teacher_id := private.current_teacher_id();
  if v_teacher_id is null then
    raise exception 'teacher is not authorized'
      using errcode = '42501';
  end if;

  if not private.teacher_has_active_plan(v_teacher_id) then
    raise exception 'teacher plan is not active'
      using errcode = '42501';
  end if;

  if p_deadline is null or p_deadline <= now() then
    raise exception 'DELIVERY_DEADLINE_NOT_FUTURE'
      using errcode = 'P0503';
  end if;

  perform private.lock_assignment_delivery(p_delivery_id);

  select *
    into v_delivery
    from public.assignment_deliveries
   where public.assignment_deliveries.id = p_delivery_id
   for update;

  if not found or v_delivery.teacher_id <> v_teacher_id then
    raise exception 'DELIVERY_NOT_FOUND'
      using errcode = 'P0501';
  end if;

  if v_delivery.status <> 'published' then
    raise exception 'DELIVERY_NOT_PUBLISHED'
      using errcode = 'P0502';
  end if;

  update public.assignment_deliveries
     set deadline = p_deadline
   where public.assignment_deliveries.id = p_delivery_id;

  delivery_id := p_delivery_id;
  status := v_delivery.status;
  deadline := p_deadline;
  return next;
end;
$$;

revoke all on function public.teacher_cancel_assignment_delivery(uuid)
  from public, anon;
revoke all on function public.teacher_update_delivery_deadline(uuid, timestamptz)
  from public, anon;

grant execute on function public.teacher_cancel_assignment_delivery(uuid)
  to authenticated;
grant execute on function public.teacher_update_delivery_deadline(uuid, timestamptz)
  to authenticated;

comment on function public.teacher_cancel_assignment_delivery(uuid) is
  'Owning active teacher cancels a still-published delivery under the shared delivery lock; submissions, answers, grades, and credits are preserved.';
comment on function public.teacher_update_delivery_deadline(uuid, timestamptz) is
  'Owning active teacher changes the deadline of a still-published delivery under the shared delivery lock.';
