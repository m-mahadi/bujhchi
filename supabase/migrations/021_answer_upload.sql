-- 021_answer_upload.sql
-- Block 25: answer image upload — private storage bucket + initiate/finalize RPCs.
-- Direct-to-Storage: the server creates rows and hands back signed upload URLs;
-- image bytes never pass through the server. No read URLs, submit, or grading here.

-- Private answer-images bucket. 2 MiB per object; JPEG/PNG only. No public or
-- authenticated SELECT policy, so unauthenticated GET on an object returns 403.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'answer-images',
  'answer-images',
  false,
  2097152,
  array['image/jpeg', 'image/png']::text[]
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Atomically supersede any current upload and create a fresh upload + per-page
-- image rows for a submission answer the calling student owns. Returns one row
-- per page so the API can mint a signed upload URL for each storage_path.
create or replace function public.student_initiate_answer_upload(
  p_submission_answer_id uuid,
  p_page_count integer
)
returns table (
  answer_upload_id uuid,
  answer_upload_image_id uuid,
  page_order integer,
  storage_path text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_student_id uuid;
  v_answer public.submission_answers%rowtype;
  v_upload_id uuid;
  v_image_id uuid;
  v_path text;
  i integer;
begin
  v_student_id := private.current_student_id();
  if v_student_id is null then
    raise exception 'student is not authorized'
      using errcode = '42501';
  end if;

  if p_page_count is null or p_page_count < 1 or p_page_count > 10 then
    raise exception 'page_count out of range'
      using errcode = '22023';
  end if;

  if not private.student_can_mutate_submission_answer(p_submission_answer_id) then
    raise exception 'submission answer not found'
      using errcode = 'P0002';
  end if;

  select *
    into v_answer
    from public.submission_answers
   where public.submission_answers.id = p_submission_answer_id
   for update;

  if v_answer.id is null or v_answer.student_id <> v_student_id then
    raise exception 'submission answer not found'
      using errcode = 'P0002';
  end if;

  -- Serialize concurrent initiates for one answer so the single-current-upload
  -- partial unique index can never be violated by a race.
  perform pg_advisory_xact_lock(170742115, hashtext(p_submission_answer_id::text));

  update public.answer_uploads
     set is_current = false
   where public.answer_uploads.submission_answer_id = p_submission_answer_id
     and public.answer_uploads.is_current = true;

  insert into public.answer_uploads (
    submission_answer_id,
    student_id,
    teacher_id,
    batch_id,
    is_current
  )
  values (
    p_submission_answer_id,
    v_answer.student_id,
    v_answer.teacher_id,
    v_answer.batch_id,
    true
  )
  returning id into v_upload_id;

  -- A replacement upload is not complete until the new current upload is
  -- finalized; avoid leaving stale "uploaded" status from the superseded row.
  update public.submission_answers
     set status = 'not_started'
   where public.submission_answers.id = p_submission_answer_id;

  for i in 1..p_page_count loop
    v_path := 'students/' || v_answer.student_id::text
           || '/answers/' || p_submission_answer_id::text
           || '/' || v_upload_id::text
           || '/' || i::text;

    insert into public.answer_upload_images (
      answer_upload_id,
      student_id,
      teacher_id,
      batch_id,
      storage_path,
      page_order
    )
    values (
      v_upload_id,
      v_answer.student_id,
      v_answer.teacher_id,
      v_answer.batch_id,
      v_path,
      i
    )
    returning id into v_image_id;

    answer_upload_id := v_upload_id;
    answer_upload_image_id := v_image_id;
    page_order := i;
    storage_path := v_path;
    return next;
  end loop;
end;
$$;

-- Marks the current upload uploaded and flips the answer to 'uploaded'.
-- Idempotent: re-finalizing returns the same success.
create or replace function public.student_finalize_answer_upload(
  p_answer_upload_id uuid,
  p_pages_uploaded integer
)
returns table (
  answer_upload_id uuid,
  status text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_student_id uuid;
  v_upload public.answer_uploads%rowtype;
  v_image_count integer;
begin
  v_student_id := private.current_student_id();
  if v_student_id is null then
    raise exception 'student is not authorized'
      using errcode = '42501';
  end if;

  select *
    into v_upload
    from public.answer_uploads
   where public.answer_uploads.id = p_answer_upload_id;

  if v_upload.id is null or v_upload.student_id <> v_student_id then
    raise exception 'answer upload not found'
      using errcode = 'P0002';
  end if;

  perform pg_advisory_xact_lock(170742115, hashtext(v_upload.submission_answer_id::text));

  select *
    into v_upload
    from public.answer_uploads
   where public.answer_uploads.id = p_answer_upload_id
   for update;

  if v_upload.id is null
     or v_upload.student_id <> v_student_id
     or v_upload.is_current is not true
     or not private.student_can_mutate_submission_answer(v_upload.submission_answer_id) then
    raise exception 'answer upload not found'
      using errcode = 'P0002';
  end if;

  select count(*)
    into v_image_count
    from public.answer_upload_images
   where public.answer_upload_images.answer_upload_id = p_answer_upload_id;

  if p_pages_uploaded is null or p_pages_uploaded < 1 or p_pages_uploaded > v_image_count then
    raise exception 'pages_uploaded out of range'
      using errcode = '22023';
  end if;

  update public.answer_uploads
     set uploaded_at = coalesce(public.answer_uploads.uploaded_at, now())
   where public.answer_uploads.id = p_answer_upload_id;

  update public.submission_answers
     set status = 'uploaded'
   where public.submission_answers.id = v_upload.submission_answer_id;

  answer_upload_id := p_answer_upload_id;
  status := 'uploaded';
  return next;
end;
$$;

revoke all on function public.student_initiate_answer_upload(uuid, integer) from public, anon;
revoke all on function public.student_finalize_answer_upload(uuid, integer) from public, anon;
grant execute on function public.student_initiate_answer_upload(uuid, integer) to authenticated, service_role;
grant execute on function public.student_finalize_answer_upload(uuid, integer) to authenticated, service_role;

comment on function public.student_initiate_answer_upload(uuid, integer) is
  'Block 25: supersede current upload, create a new answer_upload + per-page answer_upload_images for an owned submission answer; returns rows to sign.';
comment on function public.student_finalize_answer_upload(uuid, integer) is
  'Block 25: mark the owned current upload uploaded and set the submission answer status to uploaded; idempotent.';
