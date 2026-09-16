create table public.credential_types (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  pipeline_alias text,
  doctrine_pass_percent numeric(5,2),
  applicant_may_self_start boolean not null default true,
  is_active boolean not null default true
);

create table public.application_number_sequences (
  region_id uuid not null references public.regions (id),
  year int not null,
  last_value int not null default 0,
  primary key (region_id, year)
);

create table public.credential_applications (
  id uuid primary key default gen_random_uuid(),
  display_id text not null unique,
  person_id uuid not null references public.people (id),
  credential_type_id uuid not null references public.credential_types (id),
  region_id uuid references public.regions (id),
  district_id uuid references public.districts (id),
  suggested_region_id uuid references public.regions (id),
  suggested_district_id uuid references public.districts (id),
  workflow_state text not null check (workflow_state in (
    'draft_intake', 'awaiting_routing', 'awaiting_district_review',
    'awaiting_red_review', 'red_exception_review', 'invited',
    'active_pathway', 'awaiting_staff_review', 'background_check',
    'ready_for_interview', 'interview_scheduled', 'awaiting_regional_board',
    'awaiting_national', 'approved', 'credentialed',
    'on_hold', 'withdrawn', 'declined', 'archived'
  )),
  prior_workflow_state text,
  opened_reason text not null default 'initial' check (opened_reason in (
    'initial', 'upgrade', 'ordination_recommendation', 'specialized', 'reopen'
  )),
  advocate_user_id uuid references public.user_accounts (id),
  interview_coordinator_user_id uuid references public.user_accounts (id),
  submitted_getting_acquainted_at timestamptz,
  invited_at timestamptz,
  credentialed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index one_open_application_per_person
  on public.credential_applications (person_id)
  where workflow_state not in ('credentialed', 'withdrawn', 'declined', 'archived');

create table public.transition_idempotency (
  key text primary key,
  application_id uuid references public.credential_applications (id),
  action text not null,
  result jsonb not null,
  created_at timestamptz not null default now()
);

create table public.audit_events (
  id uuid primary key default gen_random_uuid(),
  person_id uuid references public.people (id),
  application_id uuid references public.credential_applications (id),
  actor_user_id uuid references public.user_accounts (id),
  action text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table public.application_invites (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.credential_applications (id),
  email text not null,
  token_hash text not null unique,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.review_assignments (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.credential_applications (id),
  kind text not null check (kind in (
    'district_review', 'red_review', 'red_exception_review',
    'doctrinal_review', 'staff_review', 'board_vote', 'national'
  )),
  assignee_user_id uuid references public.user_accounts (id),
  status text not null default 'pending' check (status in ('pending', 'completed', 'cancelled')),
  due_at timestamptz,
  completed_at timestamptz,
  cancelled_at timestamptz,
  cancelled_reason text,
  created_at timestamptz not null default now()
);

create table public.form_templates (
  id uuid primary key default gen_random_uuid(),
  form_key text not null,
  version int not null,
  json_schema jsonb not null default '{}'::jsonb,
  ui_schema jsonb not null default '{}'::jsonb,
  sensitive_json_paths jsonb not null default '[]'::jsonb,
  status text not null default 'published' check (status in ('draft', 'published', 'archived')),
  unique (form_key, version)
);

create table public.form_submissions (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.credential_applications (id),
  person_id uuid not null references public.people (id),
  form_template_id uuid not null references public.form_templates (id),
  answers jsonb not null default '{}'::jsonb,
  status text not null default 'draft' check (status in ('draft', 'submitted', 'reopened')),
  submitted_at timestamptz,
  reopened_at timestamptz,
  reopened_by uuid references public.user_accounts (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.form_submission_versions (
  id uuid primary key default gen_random_uuid(),
  form_submission_id uuid not null references public.form_submissions (id) on delete cascade,
  answers jsonb not null,
  created_at timestamptz not null default now()
);

create table public.exception_cases (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.credential_applications (id),
  person_id uuid not null references public.people (id),
  exception_kind text not null,
  status text not null check (status in (
    'additional_red_review_required', 'cleared', 'declined'
  )),
  trigger_source text not null,
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references public.user_accounts (id)
);

create table public.exception_case_payloads (
  exception_case_id uuid primary key references public.exception_cases (id) on delete cascade,
  sensitive_payload jsonb not null
);

create table public.rate_limit_events (
  id bigint generated always as identity primary key,
  actor_key text not null,
  action text not null,
  created_at timestamptz not null default now()
);

create table public.routing_rules (
  id uuid primary key default gen_random_uuid(),
  region_id uuid not null references public.regions (id),
  district_id uuid references public.districts (id),
  match_kind text not null check (match_kind in ('state', 'zip_prefix', 'church_id')),
  match_value text not null,
  unique (match_kind, match_value)
);
