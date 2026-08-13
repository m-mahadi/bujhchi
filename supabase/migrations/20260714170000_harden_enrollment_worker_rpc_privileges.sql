-- Worker enrollment RPCs must never inherit client execution privileges.

alter default privileges for role postgres in schema public
  revoke execute on functions from public, anon, authenticated;

revoke all on function public.delete_queue_message(text, bigint)
  from public, anon, authenticated;
revoke all on function public.backfill_enrollment_submissions(uuid)
  from public, anon, authenticated;

grant execute on function public.delete_queue_message(text, bigint)
  to service_role;
grant execute on function public.backfill_enrollment_submissions(uuid)
  to service_role;
