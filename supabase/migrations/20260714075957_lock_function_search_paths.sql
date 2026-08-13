-- Pin utility and trigger functions to an empty search path so caller-controlled
-- schemas can never shadow referenced objects. Qualified public references keep
-- existing trigger behavior unchanged.

alter function public.set_updated_at()
  set search_path = '';

alter function public.enforce_grade_results_release_invariant()
  set search_path = '';

alter function public.prevent_update_delete()
  set search_path = '';

alter function public.jsonb_has_only_keys(jsonb, text[])
  set search_path = '';

alter function private.question_context_from_draft(jsonb, text, integer)
  set search_path = '';
