-- 005_processing.sql
-- Block 09: processing runs, worker ledger, AI call ledger, and grading snapshots

create table public.batch_processing_runs (
  id uuid primary key default gen_random_uuid(),
  assignment_delivery_id uuid not null unique references public.assignment_deliveries (id) on delete restrict,
  teacher_id uuid not null references public.teachers (id) on delete restrict,
  batch_id uuid not null references public.batches (id) on delete restrict,
  status text not null,
  pending_count integer not null default 0,
  submitted_answer_count integer not null default 0,
  required_credit_count integer not null default 0,
  credits_consumed integer not null default 0,
  initiated_by text not null default 'system',
  started_at timestamptz,
  completed_at timestamptz,
  failed_at timestamptz,
  failure_reason text,
  retry_count integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint batch_processing_runs_status_check
    check (status in (
      'ready_to_evaluate',
      'held_inactive_plan',
      'held_insufficient_credits',
      'processing',
      'completed',
      'failed_system_error'
    )),
  constraint batch_processing_runs_pending_count_non_negative
    check (pending_count >= 0),
  constraint batch_processing_runs_submitted_answer_count_non_negative
    check (submitted_answer_count >= 0),
  constraint batch_processing_runs_required_credit_count_non_negative
    check (required_credit_count >= 0),
  constraint batch_processing_runs_credits_consumed_non_negative
    check (credits_consumed >= 0),
  constraint batch_processing_runs_retry_count_non_negative
    check (retry_count >= 0),
  constraint batch_processing_runs_initiated_by_check
    check (initiated_by in ('system', 'teacher_manual', 'admin'))
);

create index idx_batch_processing_runs_assignment_delivery_id_created_at
  on public.batch_processing_runs (assignment_delivery_id, created_at desc);

create index idx_batch_processing_runs_teacher_id_status_created_at
  on public.batch_processing_runs (teacher_id, status, created_at desc);

create trigger set_updated_at
  before update on public.batch_processing_runs
  for each row execute function public.set_updated_at();

create table public.worker_jobs (
  id uuid primary key default gen_random_uuid(),
  job_type text not null,
  idempotency_key text not null,
  queue_name text not null,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'pending',
  priority integer not null default 100,
  run_after timestamptz not null default now(),
  target_table text,
  target_id uuid,
  teacher_id uuid references public.teachers (id) on delete restrict,
  student_id uuid references public.students (id) on delete restrict,
  batch_id uuid references public.batches (id) on delete restrict,
  assignment_delivery_id uuid references public.assignment_deliveries (id) on delete restrict,
  batch_processing_run_id uuid references public.batch_processing_runs (id) on delete restrict,
  answer_upload_id uuid references public.answer_uploads (id) on delete restrict,
  attempt_count integer not null default 0,
  max_attempts integer not null default 3,
  claimed_by text,
  claimed_at timestamptz,
  last_error_code text,
  last_error_message text,
  correlation_id text,
  pgmq_msg_id bigint,
  dead_lettered_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint worker_jobs_idempotency_key_unique
    unique (idempotency_key),
  constraint worker_jobs_job_type_check
    check (job_type in (
      'close_assignment_delivery',
      'prepare_batch_processing_run',
      'grade_assignment_answer_upload',
      'release_batch_results',
      'expire_purchase_order',
      'cleanup_orphan_storage',
      'send_notification',
      'invalidate_user_sessions'
    )),
  constraint worker_jobs_status_check
    check (status in (
      'pending',
      'queued',
      'running',
      'retry_wait',
      'succeeded',
      'dead_letter',
      'cancelled'
    )),
  constraint worker_jobs_priority_non_negative
    check (priority >= 0),
  constraint worker_jobs_attempt_count_non_negative
    check (attempt_count >= 0),
  constraint worker_jobs_max_attempts_positive
    check (max_attempts > 0)
);

create index idx_worker_jobs_status_priority_run_after_created_at
  on public.worker_jobs (status, priority, run_after, created_at);

-- Hot-path indexes required by 99999-build-order.md line 117-118:
-- pending worker pull and stuck-running recovery.
create index idx_worker_jobs_queue_pending_run_after
  on public.worker_jobs (queue_name, status, run_after)
  where status = 'pending';

create index idx_worker_jobs_running_claimed_at
  on public.worker_jobs (status, claimed_at)
  where status = 'running';

create index idx_worker_jobs_job_type_status_run_after
  on public.worker_jobs (job_type, status, run_after);

create index idx_worker_jobs_batch_processing_run_id_status
  on public.worker_jobs (batch_processing_run_id, status);

create index idx_worker_jobs_answer_upload_id_status
  on public.worker_jobs (answer_upload_id, status);

create index idx_worker_jobs_teacher_id_status_created_at
  on public.worker_jobs (teacher_id, status, created_at desc);

create index idx_worker_jobs_student_id_status_created_at
  on public.worker_jobs (student_id, status, created_at desc);

create trigger set_updated_at
  before update on public.worker_jobs
  for each row execute function public.set_updated_at();

create table public.ai_provider_calls (
  id uuid primary key default gen_random_uuid(),
  request_id text,
  worker_job_id uuid references public.worker_jobs (id) on delete set null,
  feature text not null,
  status text not null,
  provider text not null,
  provider_request_id text,
  model_id text not null,
  prompt_version text,
  prompt_registry_ref text,
  output_schema_version text,
  grading_adapter_version text,
  teacher_id uuid references public.teachers (id) on delete restrict,
  student_id uuid references public.students (id) on delete restrict,
  batch_id uuid references public.batches (id) on delete restrict,
  assignment_delivery_id uuid references public.assignment_deliveries (id) on delete restrict,
  batch_processing_run_id uuid references public.batch_processing_runs (id) on delete restrict,
  answer_upload_id uuid references public.answer_uploads (id) on delete restrict,
  input_token_count integer,
  cached_input_token_count integer,
  output_token_count integer,
  image_count integer not null default 0,
  estimated_cost_micros bigint,
  cost_currency text,
  latency_ms integer,
  input_context_hashes jsonb not null default '{}'::jsonb,
  provider_usage jsonb not null default '{}'::jsonb,
  error_code text,
  error_message text,
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint ai_provider_calls_feature_check
    check (feature in (
      'assignment_grading',
      'paper_structure_extraction',
      'answer_readability',
      'weak_point_extraction',
      'class_diagnosis',
      'feedback_rewrite'
    )),
  constraint ai_provider_calls_status_check
    check (status in (
      'started',
      'succeeded',
      'input_unreadable',
      'invalid_output',
      'provider_error',
      'rate_limited',
      'cancelled'
    )),
  constraint ai_provider_calls_input_token_count_non_negative
    check (input_token_count is null or input_token_count >= 0),
  constraint ai_provider_calls_cached_input_token_count_non_negative
    check (cached_input_token_count is null or cached_input_token_count >= 0),
  constraint ai_provider_calls_output_token_count_non_negative
    check (output_token_count is null or output_token_count >= 0),
  constraint ai_provider_calls_image_count_non_negative
    check (image_count >= 0),
  constraint ai_provider_calls_estimated_cost_non_negative
    check (estimated_cost_micros is null or estimated_cost_micros >= 0),
  constraint ai_provider_calls_latency_non_negative
    check (latency_ms is null or latency_ms >= 0)
);

create index idx_ai_provider_calls_created_at
  on public.ai_provider_calls (created_at desc);

create index idx_ai_provider_calls_feature_created_at
  on public.ai_provider_calls (feature, created_at desc);

create index idx_ai_provider_calls_provider_model_created_at
  on public.ai_provider_calls (provider, model_id, created_at desc);

create index idx_ai_provider_calls_teacher_id_created_at
  on public.ai_provider_calls (teacher_id, created_at desc);

create index idx_ai_provider_calls_batch_processing_run_id_created_at
  on public.ai_provider_calls (batch_processing_run_id, created_at desc);

create index idx_ai_provider_calls_worker_job_id_created_at
  on public.ai_provider_calls (worker_job_id, created_at desc);

create index idx_ai_provider_calls_answer_upload_id_created_at
  on public.ai_provider_calls (answer_upload_id, created_at desc);

create trigger set_updated_at
  before update on public.ai_provider_calls
  for each row execute function public.set_updated_at();

alter table public.grade_results
  add constraint grade_results_ai_provider_call_id_fkey
  foreign key (ai_provider_call_id)
  references public.ai_provider_calls (id)
  on delete set null;

create table public.delivery_grading_snapshot (
  assignment_delivery_id uuid primary key references public.assignment_deliveries (id) on delete restrict,
  schema_version integer not null,
  per_question jsonb not null,
  captured_at timestamptz not null default now(),

  constraint delivery_grading_snapshot_schema_version_positive
    check (schema_version > 0),
  constraint delivery_grading_snapshot_per_question_array
    check (jsonb_typeof(per_question) = 'array')
);
