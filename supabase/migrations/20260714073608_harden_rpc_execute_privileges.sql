-- Public receives EXECUTE on new functions by default. Keep worker queue
-- primitives service-only and expose question-bank aggregates only to signed-in
-- callers. This also prevents the same privilege leak on future functions.

alter default privileges for role postgres in schema public
  revoke execute on functions from public;

revoke all on function public.read_queue_once(text, integer)
  from public, anon, authenticated;
revoke all on function public.pop_queue_once(text)
  from public, anon, authenticated;
revoke all on function public.enqueue_grading_job(
  text, text, text, jsonb, uuid, uuid, uuid, uuid, uuid, uuid, uuid,
  integer, integer, text, text
)
  from public, anon, authenticated;

grant execute on function public.read_queue_once(text, integer) to service_role;
grant execute on function public.pop_queue_once(text) to service_role;
grant execute on function public.enqueue_grading_job(
  text, text, text, jsonb, uuid, uuid, uuid, uuid, uuid, uuid, uuid,
  integer, integer, text, text
)
  to service_role;

revoke all on function public.question_bank_subjects()
  from public, anon;
revoke all on function public.question_bank_topics_with_counts(text, text)
  from public, anon;

grant execute on function public.question_bank_subjects()
  to authenticated, service_role;
grant execute on function public.question_bank_topics_with_counts(text, text)
  to authenticated, service_role;
