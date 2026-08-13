-- 015_batch_join_code_rpc.sql
-- Block 16: Join-code generation helper and teacher rotate RPC.

create extension if not exists pgcrypto with schema extensions;

create or replace function private.generate_join_code()
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_alphabet constant text := 'BCDFGHJKMNPQRSTVWXYZ23456789';
  v_result text := '';
  v_index int;
  v_byte int;
begin
  while length(v_result) < 10 loop
    v_byte := get_byte(extensions.gen_random_bytes(1), 0);
    v_index := 1 + (v_byte % length(v_alphabet));
    v_result := v_result || substr(v_alphabet, v_index, 1);
  end loop;

  return v_result;
end;
$$;

comment on function private.generate_join_code() is
  'Generates a 10-character join code from the unambiguous classroom alphabet.';

revoke all on function private.generate_join_code() from public, anon;
grant execute on function private.generate_join_code() to authenticated, service_role;

create or replace function public.teacher_rotate_batch_join_code(p_batch_id uuid)
returns table (
  batch_id uuid,
  join_code text,
  join_code_rotated_at timestamptz,
  rejected_enrollment_count bigint
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_teacher_id uuid;
  v_batch public.batches%rowtype;
  v_new_code text;
  v_attempt int;
  v_now timestamptz := now();
  v_rejected_count bigint := 0;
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

  select b.*
  into v_batch
  from public.batches as b
  where b.id = p_batch_id
    and b.teacher_id = v_teacher_id
    and b.status = 'active'
  for update;

  if not found then
    raise exception 'batch not found'
      using errcode = '42501';
  end if;

  update public.enrollments as e
  set status = 'rejected',
      responded_at = v_now,
      rejected_at = v_now
  where e.batch_id = p_batch_id
    and e.status = 'requested';

  get diagnostics v_rejected_count = row_count;

  for v_attempt in 1..10 loop
    v_new_code := private.generate_join_code();

    if v_new_code = v_batch.join_code then
      continue;
    end if;

    begin
      update public.batches as b
      set join_code = v_new_code,
          join_code_rotated_at = v_now
      where b.id = p_batch_id
      returning b.*
      into v_batch;

      return query
      select v_batch.id, v_batch.join_code, v_batch.join_code_rotated_at, v_rejected_count;
      return;
    exception
      when unique_violation then
        null;
    end;
  end loop;

  raise exception 'could not generate unique join code'
    using errcode = '22000';
end;
$$;

comment on function public.teacher_rotate_batch_join_code(uuid) is
  'Teacher-owned join-code rotation. Rejects pending requested enrollments and issues a fresh code.';

revoke all on function public.teacher_rotate_batch_join_code(uuid) from public, anon;
grant execute on function public.teacher_rotate_batch_join_code(uuid) to authenticated, service_role;
