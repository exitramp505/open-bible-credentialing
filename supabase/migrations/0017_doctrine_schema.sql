create extension if not exists pg_cron;

alter table public.review_assignments drop constraint if exists review_assignments_kind_check;
alter table public.review_assignments add constraint review_assignments_kind_check check (kind = any (array[
  'district_review'::text, 'red_review'::text, 'red_exception_review'::text,
  'doctrinal_review'::text, 'doctrinal_red_review'::text,
  'staff_review'::text, 'board_vote'::text, 'national'::text,
  'divorce_remarriage_interview'::text, 'divorce_remarriage_red_review'::text,
  'divorce_remarriage_board_action'::text
]));

create table public.doctrine_assessment_versions (
  id uuid primary key default gen_random_uuid(),
  version_key text not null unique,
  title text not null,
  status text not null default 'draft' check (status in ('draft','active','retired')),
  instructions text not null,
  honor_statement text not null,
  time_limit_minutes integer not null default 180 check (time_limit_minutes between 30 and 480),
  allow_bible boolean not null default true,
  objective_max_points integer not null default 67 check (objective_max_points > 0),
  essay_max_points integer not null default 56 check (essay_max_points > 0),
  total_max_points integer not null default 123 check (total_max_points > 0),
  scoring_policy jsonb not null default '{"extra_selection_penalty":1,"floor_per_question":0}'::jsonb,
  effective_at timestamptz,
  retired_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (total_max_points = objective_max_points + essay_max_points)
);
create unique index doctrine_one_active_version_idx on public.doctrine_assessment_versions ((status)) where status='active';

create table public.doctrine_questions (
  id uuid primary key default gen_random_uuid(),
  assessment_version_id uuid not null references public.doctrine_assessment_versions(id) on delete cascade,
  question_key text not null,
  topic_key text not null,
  topic_label text not null,
  sort_order integer not null check (sort_order > 0),
  question_type text not null check (question_type in ('objective','essay')),
  prompt text not null,
  expected_selection_count integer check (expected_selection_count is null or expected_selection_count > 0),
  selection_limit integer check (selection_limit is null or selection_limit > 0),
  max_points integer not null check (max_points > 0),
  created_at timestamptz not null default now(),
  unique(assessment_version_id,question_key),
  unique(assessment_version_id,sort_order)
);

create table public.doctrine_question_options (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references public.doctrine_questions(id) on delete cascade,
  option_key text not null,
  option_text text not null,
  sort_order integer not null check (sort_order > 0),
  created_at timestamptz not null default now(),
  unique(question_id,option_key),
  unique(question_id,sort_order)
);

create table public.doctrine_scoring_keys (
  question_id uuid primary key references public.doctrine_questions(id) on delete cascade,
  correct_option_keys text[] not null,
  scoring_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (cardinality(correct_option_keys) > 0)
);

create table public.doctrine_essay_rubrics (
  question_id uuid not null references public.doctrine_questions(id) on delete cascade,
  option_key text not null,
  rubric_text text not null,
  rubric_version integer not null default 1 check (rubric_version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key(question_id,option_key)
);

create table public.doctrine_score_policies (
  id uuid primary key default gen_random_uuid(),
  credential_type_id uuid not null references public.credential_types(id) on delete cascade,
  assessment_version_id uuid not null references public.doctrine_assessment_versions(id) on delete cascade,
  minimum_percent numeric(5,2),
  minimum_points integer,
  policy_label text not null,
  is_active boolean not null default true,
  effective_at timestamptz not null default now(),
  retired_at timestamptz,
  created_at timestamptz not null default now(),
  unique(credential_type_id,assessment_version_id,effective_at),
  check (minimum_percent is null or minimum_percent between 0 and 100),
  check (minimum_points is null or minimum_points >= 0)
);

create table public.doctrine_attempts (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.credential_applications(id) on delete cascade,
  person_id uuid not null references public.people(id) on delete cascade,
  region_id uuid references public.regions(id),
  district_id uuid references public.districts(id),
  credential_type_id uuid not null references public.credential_types(id),
  assessment_version_id uuid not null references public.doctrine_assessment_versions(id),
  attempt_number integer not null check (attempt_number > 0),
  prior_attempt_id uuid references public.doctrine_attempts(id),
  mode text not null default 'written' check (mode in ('written','oral')),
  status text not null default 'in_progress' check (status in ('in_progress','awaiting_grading','grading_in_progress','referred_to_red','retake_authorized','completed','cancelled')),
  started_at timestamptz not null default now(),
  expires_at timestamptz,
  submitted_at timestamptz,
  submission_reason text check (submission_reason is null or submission_reason in ('applicant','timeout','staff_oral')),
  objective_scored_at timestamptz,
  grading_completed_at timestamptz,
  red_reviewed_at timestamptz,
  objective_score integer,
  essay_score integer,
  final_score integer,
  final_percentage numeric(6,2),
  threshold_percent_snapshot numeric(5,2),
  threshold_points_snapshot integer,
  threshold_policy_label_snapshot text,
  result_code text not null default 'pending' check (result_code in ('pending','met_requirement','red_review_required','manual_threshold_review','clarification_required','resolved_after_red','retake_authorized','doctrinal_alignment_not_resolved','cancelled')),
  created_by_user_id uuid references public.user_accounts(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(application_id,attempt_number),
  check ((mode='written' and expires_at is not null) or mode='oral'),
  check (objective_score is null or objective_score >= 0),
  check (essay_score is null or essay_score >= 0),
  check (final_score is null or final_score >= 0)
);
create unique index doctrine_one_live_attempt_per_application_idx on public.doctrine_attempts(application_id) where status in ('in_progress','awaiting_grading','grading_in_progress','referred_to_red');

create table public.doctrine_responses (
  attempt_id uuid not null references public.doctrine_attempts(id) on delete cascade,
  question_id uuid not null references public.doctrine_questions(id) on delete cascade,
  selected_option_keys text[] not null default '{}'::text[],
  essay_option_key text,
  essay_text text,
  recorded_by_user_id uuid references public.user_accounts(id),
  saved_at timestamptz not null default now(),
  sealed_at timestamptz,
  primary key(attempt_id,question_id)
);

create table public.doctrine_objective_scores (
  attempt_id uuid not null references public.doctrine_attempts(id) on delete cascade,
  question_id uuid not null references public.doctrine_questions(id) on delete cascade,
  correct_selected_count integer not null default 0,
  selected_count integer not null default 0,
  extra_selection_count integer not null default 0,
  points_awarded integer not null default 0,
  correct_option_keys_snapshot text[] not null,
  scoring_policy_snapshot jsonb not null,
  scored_at timestamptz not null default now(),
  primary key(attempt_id,question_id)
);

create table public.doctrine_essay_reviews (
  attempt_id uuid not null references public.doctrine_attempts(id) on delete cascade,
  question_id uuid not null references public.doctrine_questions(id) on delete cascade,
  essay_option_key text not null,
  grader_user_id uuid not null references public.user_accounts(id),
  score integer not null check (score between 1 and 7),
  grader_note text,
  doctrinal_concern boolean not null default false,
  concern_note text,
  rubric_snapshot text not null,
  graded_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key(attempt_id,question_id),
  check (not doctrinal_concern or nullif(trim(coalesce(concern_note,'')),'') is not null)
);

create table public.doctrine_red_reviews (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references public.doctrine_attempts(id) on delete cascade,
  red_user_id uuid not null references public.user_accounts(id),
  outcome text not null check (outcome in ('cleared','retake_authorized','clarification_required','not_aligned')),
  notes text,
  reviewed_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table public.doctrine_retake_authorizations (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.credential_applications(id) on delete cascade,
  source_attempt_id uuid not null references public.doctrine_attempts(id) on delete cascade,
  authorized_by uuid not null references public.user_accounts(id),
  reason text not null,
  required_essay_topics jsonb not null default '[]'::jsonb,
  status text not null default 'active' check (status in ('active','used','cancelled')),
  created_at timestamptz not null default now(),
  used_at timestamptz
);
create unique index doctrine_one_active_retake_idx on public.doctrine_retake_authorizations(source_attempt_id) where status='active';

create index doctrine_questions_version_idx on public.doctrine_questions(assessment_version_id,sort_order);
create index doctrine_options_question_idx on public.doctrine_question_options(question_id,sort_order);
create index doctrine_policies_type_version_idx on public.doctrine_score_policies(credential_type_id,assessment_version_id,is_active);
create index doctrine_attempts_application_idx on public.doctrine_attempts(application_id,attempt_number desc);
create index doctrine_attempts_region_status_idx on public.doctrine_attempts(region_id,status,submitted_at desc);
create index doctrine_attempts_person_idx on public.doctrine_attempts(person_id,created_at desc);
create index doctrine_attempts_version_idx on public.doctrine_attempts(assessment_version_id);
create index doctrine_attempts_credential_type_idx on public.doctrine_attempts(credential_type_id);
create index doctrine_attempts_prior_idx on public.doctrine_attempts(prior_attempt_id) where prior_attempt_id is not null;
create index doctrine_responses_question_idx on public.doctrine_responses(question_id);
create index doctrine_responses_recorded_by_idx on public.doctrine_responses(recorded_by_user_id) where recorded_by_user_id is not null;
create index doctrine_objective_scores_question_idx on public.doctrine_objective_scores(question_id);
create index doctrine_essay_reviews_question_idx on public.doctrine_essay_reviews(question_id);
create index doctrine_essay_reviews_grader_idx on public.doctrine_essay_reviews(grader_user_id);
create index doctrine_red_reviews_attempt_idx on public.doctrine_red_reviews(attempt_id,reviewed_at desc);
create index doctrine_red_reviews_user_idx on public.doctrine_red_reviews(red_user_id);
create index doctrine_retake_application_idx on public.doctrine_retake_authorizations(application_id,status);
create index doctrine_retake_authorized_by_idx on public.doctrine_retake_authorizations(authorized_by);
