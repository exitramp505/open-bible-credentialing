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
  status text not null default 'in_progress' check (status in (
    'in_progress','awaiting_grading','grading_in_progress','referred_to_red',
    'retake_authorized','completed','cancelled'
  )),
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
  result_code text not null default 'pending' check (result_code in (
    'pending','met_requirement','red_review_required','manual_threshold_review',
    'clarification_required','resolved_after_red','retake_authorized',
    'doctrinal_alignment_not_resolved','cancelled'
  )),
  created_by_user_id uuid references public.user_accounts(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(application_id,attempt_number),
  check ((mode='written' and expires_at is not null) or mode='oral'),
  check (objective_score is null or objective_score >= 0),
  check (essay_score is null or essay_score >= 0),
  check (final_score is null or final_score >= 0)
);

create unique index doctrine_one_live_attempt_per_application_idx on public.doctrine_attempts(application_id)
where status in ('in_progress','awaiting_grading','grading_in_progress','referred_to_red');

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
create index doctrine_objective_scores_question_idx on public.doctrine_objective_scores(question_id);
create index doctrine_essay_reviews_question_idx on public.doctrine_essay_reviews(question_id);
create index doctrine_essay_reviews_grader_idx on public.doctrine_essay_reviews(grader_user_id);
create index doctrine_red_reviews_attempt_idx on public.doctrine_red_reviews(attempt_id,reviewed_at desc);
create index doctrine_red_reviews_user_idx on public.doctrine_red_reviews(red_user_id);
create index doctrine_retake_application_idx on public.doctrine_retake_authorizations(application_id,status);
create index doctrine_retake_authorized_by_idx on public.doctrine_retake_authorizations(authorized_by);

alter table public.doctrine_assessment_versions enable row level security;
alter table public.doctrine_questions enable row level security;
alter table public.doctrine_question_options enable row level security;
alter table public.doctrine_scoring_keys enable row level security;
alter table public.doctrine_essay_rubrics enable row level security;
alter table public.doctrine_score_policies enable row level security;
alter table public.doctrine_attempts enable row level security;
alter table public.doctrine_responses enable row level security;
alter table public.doctrine_objective_scores enable row level security;
alter table public.doctrine_essay_reviews enable row level security;
alter table public.doctrine_red_reviews enable row level security;
alter table public.doctrine_retake_authorizations enable row level security;

revoke all on public.doctrine_assessment_versions, public.doctrine_questions, public.doctrine_question_options,
  public.doctrine_scoring_keys, public.doctrine_essay_rubrics, public.doctrine_score_policies,
  public.doctrine_attempts, public.doctrine_responses, public.doctrine_objective_scores,
  public.doctrine_essay_reviews, public.doctrine_red_reviews, public.doctrine_retake_authorizations
from anon,authenticated;

grant select on public.doctrine_assessment_versions, public.doctrine_questions, public.doctrine_question_options,
  public.doctrine_attempts, public.doctrine_responses, public.doctrine_scoring_keys, public.doctrine_essay_rubrics,
  public.doctrine_score_policies, public.doctrine_objective_scores, public.doctrine_essay_reviews,
  public.doctrine_red_reviews, public.doctrine_retake_authorizations to authenticated;
grant insert,update on public.doctrine_responses to authenticated;
grant select,insert,update,delete on public.doctrine_assessment_versions, public.doctrine_questions, public.doctrine_question_options,
  public.doctrine_scoring_keys, public.doctrine_essay_rubrics, public.doctrine_score_policies,
  public.doctrine_attempts, public.doctrine_responses, public.doctrine_objective_scores,
  public.doctrine_essay_reviews, public.doctrine_red_reviews, public.doctrine_retake_authorizations to service_role;

create or replace function app_private.user_is_doctrine_staff()
returns boolean language sql stable security definer set search_path='' as $$
  select exists (
    select 1 from public.role_assignments ra
    where ra.user_id=(select auth.uid())
      and ra.starts_at<=current_date and (ra.ends_at is null or ra.ends_at>=current_date)
      and ra.role_key in ('national_administrator','credentialing_manager','regional_administrator','red','doctrinal_reviewer')
  );
$$;
revoke execute on function app_private.user_is_doctrine_staff() from public,anon;
grant execute on function app_private.user_is_doctrine_staff() to authenticated,service_role;

create or replace function app_private.user_can_review_doctrine(p_region_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select app_private.user_is_national_admin()
    or app_private.user_has_role('credentialing_manager',p_region_id)
    or app_private.user_has_role('regional_administrator',p_region_id)
    or app_private.user_has_role('red',p_region_id)
    or app_private.user_has_role('doctrinal_reviewer',p_region_id);
$$;
revoke execute on function app_private.user_can_review_doctrine(uuid) from public,anon;
grant execute on function app_private.user_can_review_doctrine(uuid) to authenticated,service_role;

create or replace function app_private.actor_can_review_doctrine(p_actor uuid,p_region_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select exists (
    select 1 from public.role_assignments ra
    where ra.user_id=p_actor
      and ra.starts_at<=current_date and (ra.ends_at is null or ra.ends_at>=current_date)
      and ra.role_key='national_administrator'
  ) or exists (
    select 1 from public.role_assignments ra
    where ra.user_id=p_actor and ra.region_id is not distinct from p_region_id
      and ra.starts_at<=current_date and (ra.ends_at is null or ra.ends_at>=current_date)
      and ra.role_key in ('credentialing_manager','regional_administrator','red','doctrinal_reviewer')
  );
$$;
revoke execute on function app_private.actor_can_review_doctrine(uuid,uuid) from public,anon,authenticated;
grant execute on function app_private.actor_can_review_doctrine(uuid,uuid) to service_role;

create or replace function app_private.actor_can_red_review_doctrine(p_actor uuid,p_region_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select exists (
    select 1 from public.role_assignments ra
    where ra.user_id=p_actor
      and ra.starts_at<=current_date and (ra.ends_at is null or ra.ends_at>=current_date)
      and ra.role_key='national_administrator'
  ) or exists (
    select 1 from public.role_assignments ra
    where ra.user_id=p_actor and ra.region_id is not distinct from p_region_id
      and ra.starts_at<=current_date and (ra.ends_at is null or ra.ends_at>=current_date)
      and ra.role_key in ('credentialing_manager','regional_administrator','red')
  );
$$;
revoke execute on function app_private.actor_can_red_review_doctrine(uuid,uuid) from public,anon,authenticated;
grant execute on function app_private.actor_can_red_review_doctrine(uuid,uuid) to service_role;

create policy doctrine_versions_select on public.doctrine_assessment_versions for select to authenticated using (
  app_private.user_is_doctrine_staff() or exists (
    select 1 from public.doctrine_attempts a
    where a.assessment_version_id=id and app_private.is_application_owner(a.application_id)
  )
);
create policy doctrine_questions_select on public.doctrine_questions for select to authenticated using (
  app_private.user_is_doctrine_staff() or exists (
    select 1 from public.doctrine_attempts a
    where a.assessment_version_id=assessment_version_id and app_private.is_application_owner(a.application_id)
      and a.status='in_progress' and (a.expires_at is null or a.expires_at>now())
  )
);
create policy doctrine_options_select on public.doctrine_question_options for select to authenticated using (
  app_private.user_is_doctrine_staff() or exists (
    select 1 from public.doctrine_questions q join public.doctrine_attempts a on a.assessment_version_id=q.assessment_version_id
    where q.id=question_id and app_private.is_application_owner(a.application_id)
      and a.status='in_progress' and (a.expires_at is null or a.expires_at>now())
  )
);
create policy doctrine_keys_staff_select on public.doctrine_scoring_keys for select to authenticated using (app_private.user_is_doctrine_staff());
create policy doctrine_rubrics_staff_select on public.doctrine_essay_rubrics for select to authenticated using (app_private.user_is_doctrine_staff());
create policy doctrine_policies_staff_select on public.doctrine_score_policies for select to authenticated using (app_private.user_is_doctrine_staff());

create policy doctrine_attempts_select on public.doctrine_attempts for select to authenticated using (
  app_private.is_application_owner(application_id) or app_private.user_can_review_doctrine(region_id)
);

create policy doctrine_responses_select on public.doctrine_responses for select to authenticated using (
  exists (select 1 from public.doctrine_attempts a where a.id=attempt_id and (
    app_private.is_application_owner(a.application_id) or app_private.user_can_review_doctrine(a.region_id)
  ))
);
create policy doctrine_responses_insert on public.doctrine_responses for insert to authenticated with check (
  exists (select 1 from public.doctrine_attempts a join public.doctrine_questions q on q.id=question_id
    where a.id=attempt_id and q.assessment_version_id=a.assessment_version_id
      and app_private.is_application_owner(a.application_id) and a.mode='written' and a.status='in_progress'
      and a.expires_at>now())
);
create policy doctrine_responses_update on public.doctrine_responses for update to authenticated using (
  exists (select 1 from public.doctrine_attempts a where a.id=attempt_id
    and app_private.is_application_owner(a.application_id) and a.mode='written' and a.status='in_progress'
    and a.expires_at>now() and sealed_at is null)
) with check (
  exists (select 1 from public.doctrine_attempts a join public.doctrine_questions q on q.id=question_id
    where a.id=attempt_id and q.assessment_version_id=a.assessment_version_id
      and app_private.is_application_owner(a.application_id) and a.mode='written' and a.status='in_progress'
      and a.expires_at>now())
);

create policy doctrine_objective_staff_select on public.doctrine_objective_scores for select to authenticated using (
  exists (select 1 from public.doctrine_attempts a where a.id=attempt_id and app_private.user_can_review_doctrine(a.region_id))
);
create policy doctrine_essay_reviews_staff_select on public.doctrine_essay_reviews for select to authenticated using (
  exists (select 1 from public.doctrine_attempts a where a.id=attempt_id and app_private.user_can_review_doctrine(a.region_id))
);
create policy doctrine_red_reviews_staff_select on public.doctrine_red_reviews for select to authenticated using (
  exists (select 1 from public.doctrine_attempts a where a.id=attempt_id and app_private.user_can_review_doctrine(a.region_id))
);
create policy doctrine_retake_staff_select on public.doctrine_retake_authorizations for select to authenticated using (
  exists (select 1 from public.credential_applications a where a.id=application_id and app_private.user_can_review_doctrine(coalesce(a.region_id,a.suggested_region_id)))
);

create or replace function app_private.doctrine_validate_response()
returns trigger language plpgsql set search_path='' as $$
declare
  v_type text; v_version uuid; v_expected int; v_limit int; v_option_count int; v_valid_count int;
begin
  select q.question_type,q.assessment_version_id,q.expected_selection_count,q.selection_limit
    into v_type,v_version,v_expected,v_limit from public.doctrine_questions q where q.id=new.question_id;
  if not exists(select 1 from public.doctrine_attempts a where a.id=new.attempt_id and a.assessment_version_id=v_version) then
    raise exception 'Question does not belong to this assessment attempt';
  end if;
  if v_type='objective' then
    if new.essay_option_key is not null or nullif(trim(coalesce(new.essay_text,'')),'') is not null then raise exception 'Objective responses cannot contain essay text'; end if;
    select count(*) into v_valid_count from unnest(new.selected_option_keys) k where exists(select 1 from public.doctrine_question_options o where o.question_id=new.question_id and o.option_key=k);
    v_option_count:=cardinality(new.selected_option_keys);
    if v_valid_count<>v_option_count then raise exception 'Invalid objective answer option'; end if;
    if v_limit is not null and v_option_count>v_limit then raise exception 'Too many choices selected for this question'; end if;
  else
    if cardinality(new.selected_option_keys)>0 then raise exception 'Essay responses cannot contain objective selections'; end if;
    if new.essay_option_key is not null and not exists(select 1 from public.doctrine_question_options o where o.question_id=new.question_id and o.option_key=new.essay_option_key) then raise exception 'Invalid essay option'; end if;
  end if;
  new.saved_at:=now();
  return new;
end;
$$;
revoke execute on function app_private.doctrine_validate_response() from public,anon,authenticated;
create trigger doctrine_validate_response before insert or update on public.doctrine_responses for each row execute function app_private.doctrine_validate_response();

create or replace function app_private.doctrine_audit_response()
returns trigger language plpgsql security definer set search_path='' as $$
declare v_person uuid; v_app uuid;
begin
  select a.person_id,a.application_id into v_person,v_app from public.doctrine_attempts a where a.id=new.attempt_id;
  insert into public.audit_events(person_id,application_id,actor_user_id,action,details)
  values(v_person,v_app,(select auth.uid()),'doctrine_response_saved',jsonb_build_object('attempt_id',new.attempt_id,'question_id',new.question_id));
  return new;
end;
$$;
revoke execute on function app_private.doctrine_audit_response() from public,anon,authenticated;
create trigger doctrine_audit_response after insert or update on public.doctrine_responses for each row execute function app_private.doctrine_audit_response();

create or replace function public.current_applicant_doctrine_context()
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare
  v_app uuid; v_attempt public.doctrine_attempts%rowtype; v_can_start boolean:=false; v_ref_status text; v_active_version uuid;
begin
  select a.id into v_app from public.credential_applications a join public.people p on p.id=a.person_id
  where p.user_id=(select auth.uid()) and a.workflow_state='active_pathway' order by a.created_at desc limit 1;
  if v_app is null then return null; end if;
  select status into v_ref_status from public.reference_sets where application_id=v_app;
  select id into v_active_version from public.doctrine_assessment_versions where status='active' order by effective_at desc nulls last,created_at desc limit 1;
  select * into v_attempt from public.doctrine_attempts where application_id=v_app order by attempt_number desc limit 1;
  v_can_start := v_active_version is not null and v_ref_status in ('in_progress','completed') and (v_attempt.id is null or v_attempt.status='retake_authorized');
  return jsonb_build_object(
    'applicationId',v_app,'canStart',v_can_start,'referencesStatus',coalesce(v_ref_status,'not_started'),
    'attempt',case when v_attempt.id is null then null else jsonb_build_object(
      'id',v_attempt.id,'attemptNumber',v_attempt.attempt_number,'mode',v_attempt.mode,'status',v_attempt.status,
      'startedAt',v_attempt.started_at,'expiresAt',v_attempt.expires_at,'submittedAt',v_attempt.submitted_at,
      'resultCode',v_attempt.result_code
    ) end,
    'history',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'attemptNumber',a.attempt_number,'mode',a.mode,'status',a.status,'startedAt',a.started_at,'submittedAt',a.submitted_at,'resultCode',a.result_code) order by a.attempt_number desc) from public.doctrine_attempts a where a.application_id=v_app),'[]'::jsonb),
    'assessment',case when v_attempt.id is null or v_attempt.status<>'in_progress' or (v_attempt.expires_at is not null and v_attempt.expires_at<=now()) then null else (
      select jsonb_build_object(
        'versionKey',v.version_key,'title',v.title,'instructions',v.instructions,'honorStatement',v.honor_statement,
        'timeLimitMinutes',v.time_limit_minutes,'allowBible',v.allow_bible,
        'questions',coalesce(jsonb_agg(jsonb_build_object(
          'id',q.id,'questionKey',q.question_key,'topicKey',q.topic_key,'topicLabel',q.topic_label,'sortOrder',q.sort_order,
          'questionType',q.question_type,'prompt',q.prompt,'expectedSelectionCount',q.expected_selection_count,'selectionLimit',q.selection_limit,'maxPoints',q.max_points,
          'options',(select coalesce(jsonb_agg(jsonb_build_object('key',o.option_key,'text',o.option_text,'sortOrder',o.sort_order) order by o.sort_order),'[]'::jsonb) from public.doctrine_question_options o where o.question_id=q.id),
          'response',(select jsonb_build_object('selectedOptionKeys',r.selected_option_keys,'essayOptionKey',r.essay_option_key,'essayText',coalesce(r.essay_text,''),'savedAt',r.saved_at) from public.doctrine_responses r where r.attempt_id=v_attempt.id and r.question_id=q.id)
        ) order by q.sort_order),'[]'::jsonb)
      ) from public.doctrine_assessment_versions v join public.doctrine_questions q on q.assessment_version_id=v.id where v.id=v_attempt.assessment_version_id group by v.id
    ) end
  );
end;
$$;
revoke execute on function public.current_applicant_doctrine_context() from public,anon;
grant execute on function public.current_applicant_doctrine_context() to authenticated;

create or replace function public.save_applicant_doctrine_response(p_attempt_id uuid,p_question_id uuid,p_selected_option_keys text[] default '{}'::text[],p_essay_option_key text default null,p_essay_text text default null)
returns timestamptz language plpgsql security invoker set search_path='' as $$
declare v_saved timestamptz;
begin
  if not exists(select 1 from public.doctrine_attempts a where a.id=p_attempt_id and app_private.is_application_owner(a.application_id) and a.mode='written' and a.status='in_progress' and a.expires_at>now()) then
    raise exception 'This assessment attempt is not open for editing';
  end if;
  insert into public.doctrine_responses(attempt_id,question_id,selected_option_keys,essay_option_key,essay_text)
  values(p_attempt_id,p_question_id,coalesce(p_selected_option_keys,'{}'::text[]),p_essay_option_key,p_essay_text)
  on conflict(attempt_id,question_id) do update set selected_option_keys=excluded.selected_option_keys,essay_option_key=excluded.essay_option_key,essay_text=excluded.essay_text
  returning saved_at into v_saved;
  return v_saved;
end;
$$;
revoke execute on function public.save_applicant_doctrine_response(uuid,uuid,text[],text,text) from public,anon;
grant execute on function public.save_applicant_doctrine_response(uuid,uuid,text[],text,text) to authenticated;

create or replace function app_private.doctrine_finalize_submission(p_attempt_id uuid,p_submission_reason text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  v_attempt public.doctrine_attempts%rowtype; v_question record; v_selected text[]; v_correct text[]; v_correct_selected int; v_selected_count int; v_extra int; v_points int; v_total int:=0; v_floor int; v_penalty int; v_reviewer uuid;
begin
  select * into v_attempt from public.doctrine_attempts where id=p_attempt_id for update;
  if v_attempt.id is null then raise exception 'Doctrine attempt not found'; end if;
  if v_attempt.status<>'in_progress' then return jsonb_build_object('attemptId',v_attempt.id,'status',v_attempt.status,'objectiveScore',v_attempt.objective_score); end if;
  if p_submission_reason not in ('applicant','timeout','staff_oral') then raise exception 'Invalid submission reason'; end if;
  delete from public.doctrine_objective_scores where attempt_id=p_attempt_id;
  select coalesce((v.scoring_policy->>'floor_per_question')::int,0),coalesce((v.scoring_policy->>'extra_selection_penalty')::int,1) into v_floor,v_penalty from public.doctrine_assessment_versions v where v.id=v_attempt.assessment_version_id;
  for v_question in select q.id,q.max_points,k.correct_option_keys,v.scoring_policy from public.doctrine_questions q join public.doctrine_scoring_keys k on k.question_id=q.id join public.doctrine_assessment_versions v on v.id=q.assessment_version_id where q.assessment_version_id=v_attempt.assessment_version_id and q.question_type='objective' order by q.sort_order loop
    select coalesce(r.selected_option_keys,'{}'::text[]) into v_selected from public.doctrine_responses r where r.attempt_id=p_attempt_id and r.question_id=v_question.id;
    v_selected:=coalesce(v_selected,'{}'::text[]); v_correct:=v_question.correct_option_keys; v_selected_count:=cardinality(v_selected);
    select count(*) into v_correct_selected from unnest(v_selected) s where s=any(v_correct);
    v_extra:=greatest(0,v_selected_count-cardinality(v_correct));
    v_points:=greatest(v_floor,least(v_question.max_points,v_correct_selected-(v_extra*v_penalty)));
    insert into public.doctrine_objective_scores(attempt_id,question_id,correct_selected_count,selected_count,extra_selection_count,points_awarded,correct_option_keys_snapshot,scoring_policy_snapshot)
    values(p_attempt_id,v_question.id,v_correct_selected,v_selected_count,v_extra,v_points,v_correct,v_question.scoring_policy);
    v_total:=v_total+v_points;
  end loop;
  update public.doctrine_responses set sealed_at=now() where attempt_id=p_attempt_id;
  update public.doctrine_attempts set status='awaiting_grading',submitted_at=now(),submission_reason=p_submission_reason,objective_scored_at=now(),objective_score=v_total,updated_at=now() where id=p_attempt_id;
  select ra.user_id into v_reviewer from public.role_assignments ra where ra.role_key='doctrinal_reviewer' and ra.region_id is not distinct from v_attempt.region_id and ra.starts_at<=current_date and (ra.ends_at is null or ra.ends_at>=current_date) order by ra.created_at limit 1;
  if v_reviewer is null then select ra.user_id into v_reviewer from public.role_assignments ra where ra.role_key='credentialing_manager' and ra.region_id is not distinct from v_attempt.region_id and ra.starts_at<=current_date and (ra.ends_at is null or ra.ends_at>=current_date) order by ra.created_at limit 1; end if;
  if not exists(select 1 from public.review_assignments where application_id=v_attempt.application_id and kind='doctrinal_review' and status='pending') then
    insert into public.review_assignments(application_id,kind,assignee_user_id,status) values(v_attempt.application_id,'doctrinal_review',v_reviewer,'pending');
  end if;
  insert into public.audit_events(person_id,application_id,action,details) values(v_attempt.person_id,v_attempt.application_id,'doctrine_assessment_submitted',jsonb_build_object('attempt_id',p_attempt_id,'attempt_number',v_attempt.attempt_number,'reason',p_submission_reason,'objective_score',v_total));
  return jsonb_build_object('attemptId',p_attempt_id,'status','awaiting_grading','objectiveScore',v_total);
end;
$$;
revoke execute on function app_private.doctrine_finalize_submission(uuid,text) from public,anon,authenticated;

create or replace function public.server_start_doctrine_attempt(p_user_id uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  v_app public.credential_applications%rowtype; v_person uuid; v_version public.doctrine_assessment_versions%rowtype; v_latest public.doctrine_attempts%rowtype; v_attempt uuid; v_num int; v_ref text; v_policy record; v_retake uuid;
begin
  select a.* into v_app from public.credential_applications a join public.people p on p.id=a.person_id where p.user_id=p_user_id and a.workflow_state='active_pathway' order by a.created_at desc limit 1;
  if v_app.id is null then raise exception 'No active credentialing application is attached to this account'; end if;
  v_person:=v_app.person_id;
  select status into v_ref from public.reference_sets where application_id=v_app.id;
  if v_ref not in ('in_progress','completed') then raise exception 'Send your reference requests before beginning the doctrine assessment'; end if;
  select * into v_version from public.doctrine_assessment_versions where status='active' order by effective_at desc nulls last,created_at desc limit 1;
  if v_version.id is null then raise exception 'No doctrine assessment is currently active'; end if;
  select * into v_latest from public.doctrine_attempts where application_id=v_app.id order by attempt_number desc limit 1;
  if v_latest.id is not null and v_latest.status='in_progress' then return jsonb_build_object('attemptId',v_latest.id,'status',v_latest.status); end if;
  if v_latest.id is not null then
    if v_latest.status<>'retake_authorized' then raise exception 'A new doctrine attempt has not been authorized'; end if;
    select id into v_retake from public.doctrine_retake_authorizations where source_attempt_id=v_latest.id and status='active' order by created_at desc limit 1;
    if v_retake is null then raise exception 'Retake authorization is missing'; end if;
  end if;
  v_num:=coalesce(v_latest.attempt_number,0)+1;
  select p.minimum_percent,p.minimum_points,p.policy_label into v_policy from public.doctrine_score_policies p where p.credential_type_id=v_app.credential_type_id and p.assessment_version_id=v_version.id and p.is_active order by p.effective_at desc limit 1;
  insert into public.doctrine_attempts(application_id,person_id,region_id,district_id,credential_type_id,assessment_version_id,attempt_number,prior_attempt_id,mode,status,started_at,expires_at,threshold_percent_snapshot,threshold_points_snapshot,threshold_policy_label_snapshot)
  values(v_app.id,v_person,coalesce(v_app.region_id,v_app.suggested_region_id),coalesce(v_app.district_id,v_app.suggested_district_id),v_app.credential_type_id,v_version.id,v_num,v_latest.id,'written','in_progress',now(),now()+make_interval(mins=>v_version.time_limit_minutes),v_policy.minimum_percent,v_policy.minimum_points,v_policy.policy_label)
  returning id into v_attempt;
  if v_retake is not null then update public.doctrine_retake_authorizations set status='used',used_at=now() where id=v_retake; end if;
  insert into public.audit_events(person_id,application_id,actor_user_id,action,details) values(v_person,v_app.id,p_user_id,'doctrine_attempt_started',jsonb_build_object('attempt_id',v_attempt,'attempt_number',v_num,'mode','written','version',v_version.version_key));
  return jsonb_build_object('attemptId',v_attempt,'status','in_progress');
end;
$$;
revoke execute on function public.server_start_doctrine_attempt(uuid) from public,anon,authenticated;
grant execute on function public.server_start_doctrine_attempt(uuid) to service_role;

create or replace function public.server_submit_doctrine_attempt(p_attempt_id uuid,p_user_id uuid default null,p_actor_user_id uuid default null,p_submission_reason text default 'applicant')
returns jsonb language plpgsql security invoker set search_path='' as $$
declare v_attempt public.doctrine_attempts%rowtype;
begin
  select * into v_attempt from public.doctrine_attempts where id=p_attempt_id;
  if v_attempt.id is null then raise exception 'Doctrine attempt not found'; end if;
  if p_user_id is not null and not exists(select 1 from public.people p where p.id=v_attempt.person_id and p.user_id=p_user_id) then raise exception 'Doctrine attempt not found'; end if;
  if p_actor_user_id is not null and not app_private.actor_can_review_doctrine(p_actor_user_id,v_attempt.region_id) then raise exception 'Not authorized to submit this doctrine attempt'; end if;
  if v_attempt.mode='oral' and p_actor_user_id is null then raise exception 'Oral attempts must be submitted by credentialing staff'; end if;
  return app_private.doctrine_finalize_submission(p_attempt_id,p_submission_reason);
end;
$$;
revoke execute on function public.server_submit_doctrine_attempt(uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.server_submit_doctrine_attempt(uuid,uuid,uuid,text) to service_role;

create or replace function public.server_save_doctrine_essay_review(p_attempt_id uuid,p_question_id uuid,p_actor_user_id uuid,p_score int,p_grader_note text,p_doctrinal_concern boolean,p_concern_note text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare v_attempt public.doctrine_attempts%rowtype; v_option text; v_rubric text; v_count int;
begin
  select * into v_attempt from public.doctrine_attempts where id=p_attempt_id;
  if v_attempt.id is null or not app_private.actor_can_review_doctrine(p_actor_user_id,v_attempt.region_id) then raise exception 'Not authorized to grade this doctrine attempt'; end if;
  if v_attempt.status not in ('awaiting_grading','grading_in_progress') then raise exception 'This doctrine attempt is not open for essay grading'; end if;
  if p_score not between 1 and 7 then raise exception 'Essay scores must be between 1 and 7'; end if;
  select r.essay_option_key into v_option from public.doctrine_responses r join public.doctrine_questions q on q.id=r.question_id where r.attempt_id=p_attempt_id and r.question_id=p_question_id and q.question_type='essay' and q.assessment_version_id=v_attempt.assessment_version_id and nullif(trim(coalesce(r.essay_text,'')),'') is not null;
  if v_option is null then raise exception 'This essay response is missing or incomplete'; end if;
  select rubric_text into v_rubric from public.doctrine_essay_rubrics where question_id=p_question_id and option_key=v_option;
  if v_rubric is null then raise exception 'Essay rubric is not configured'; end if;
  insert into public.doctrine_essay_reviews(attempt_id,question_id,essay_option_key,grader_user_id,score,grader_note,doctrinal_concern,concern_note,rubric_snapshot,graded_at,updated_at)
  values(p_attempt_id,p_question_id,v_option,p_actor_user_id,p_score,nullif(trim(coalesce(p_grader_note,'')),''),p_doctrinal_concern,nullif(trim(coalesce(p_concern_note,'')),''),v_rubric,now(),now())
  on conflict(attempt_id,question_id) do update set essay_option_key=excluded.essay_option_key,grader_user_id=excluded.grader_user_id,score=excluded.score,grader_note=excluded.grader_note,doctrinal_concern=excluded.doctrinal_concern,concern_note=excluded.concern_note,rubric_snapshot=excluded.rubric_snapshot,graded_at=now(),updated_at=now();
  update public.doctrine_attempts set status='grading_in_progress',updated_at=now() where id=p_attempt_id and status='awaiting_grading';
  select count(*) into v_count from public.doctrine_essay_reviews where attempt_id=p_attempt_id;
  insert into public.audit_events(person_id,application_id,actor_user_id,action,details) values(v_attempt.person_id,v_attempt.application_id,p_actor_user_id,'doctrine_essay_review_saved',jsonb_build_object('attempt_id',p_attempt_id,'question_id',p_question_id,'score',p_score,'doctrinal_concern',p_doctrinal_concern));
  return jsonb_build_object('saved',true,'gradedCount',v_count);
end;
$$;
revoke execute on function public.server_save_doctrine_essay_review(uuid,uuid,uuid,int,text,boolean,text) from public,anon,authenticated;
grant execute on function public.server_save_doctrine_essay_review(uuid,uuid,uuid,int,text,boolean,text) to service_role;

create or replace function public.server_finalize_doctrine_grading(p_attempt_id uuid,p_actor_user_id uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare v_attempt public.doctrine_attempts%rowtype; v_expected int; v_graded int; v_essay int; v_final int; v_percent numeric(6,2); v_concerns int; v_met boolean; v_status text; v_result text; v_red uuid;
begin
  select * into v_attempt from public.doctrine_attempts where id=p_attempt_id for update;
  if v_attempt.id is null or not app_private.actor_can_review_doctrine(p_actor_user_id,v_attempt.region_id) then raise exception 'Not authorized to finalize this doctrine attempt'; end if;
  if v_attempt.status not in ('awaiting_grading','grading_in_progress') then raise exception 'This doctrine attempt is not ready for final grading'; end if;
  select count(*) into v_expected from public.doctrine_questions where assessment_version_id=v_attempt.assessment_version_id and question_type='essay';
  select count(*),coalesce(sum(score),0),count(*) filter(where doctrinal_concern) into v_graded,v_essay,v_concerns from public.doctrine_essay_reviews where attempt_id=p_attempt_id;
  if v_graded<>v_expected then raise exception 'All essay responses must be graded before finalizing'; end if;
  v_final:=coalesce(v_attempt.objective_score,0)+v_essay;
  select round((v_final::numeric/nullif(total_max_points,0))*100,2) into v_percent from public.doctrine_assessment_versions where id=v_attempt.assessment_version_id;
  if v_attempt.threshold_points_snapshot is not null then v_met:=v_final>=v_attempt.threshold_points_snapshot;
  elsif v_attempt.threshold_percent_snapshot is not null then v_met:=v_percent>=v_attempt.threshold_percent_snapshot;
  else v_met:=null; end if;
  if v_met is true and v_concerns=0 then v_status:='completed'; v_result:='met_requirement';
  elsif v_met is null then v_status:='referred_to_red'; v_result:='manual_threshold_review';
  else v_status:='referred_to_red'; v_result:='red_review_required'; end if;
  update public.doctrine_attempts set essay_score=v_essay,final_score=v_final,final_percentage=v_percent,grading_completed_at=now(),status=v_status,result_code=v_result,updated_at=now() where id=p_attempt_id;
  update public.review_assignments set status='completed',completed_at=now() where application_id=v_attempt.application_id and kind='doctrinal_review' and status='pending';
  if v_status='referred_to_red' and not exists(select 1 from public.review_assignments where application_id=v_attempt.application_id and kind='doctrinal_red_review' and status='pending') then
    select ra.user_id into v_red from public.role_assignments ra where ra.role_key='red' and ra.region_id is not distinct from v_attempt.region_id and ra.starts_at<=current_date and (ra.ends_at is null or ra.ends_at>=current_date) order by ra.created_at limit 1;
    insert into public.review_assignments(application_id,kind,assignee_user_id,status) values(v_attempt.application_id,'doctrinal_red_review',v_red,'pending');
  end if;
  insert into public.audit_events(person_id,application_id,actor_user_id,action,details) values(v_attempt.person_id,v_attempt.application_id,p_actor_user_id,'doctrine_grading_finalized',jsonb_build_object('attempt_id',p_attempt_id,'objective_score',v_attempt.objective_score,'essay_score',v_essay,'final_score',v_final,'final_percentage',v_percent,'doctrinal_concerns',v_concerns,'result_code',v_result));
  return jsonb_build_object('status',v_status,'resultCode',v_result,'objectiveScore',v_attempt.objective_score,'essayScore',v_essay,'finalScore',v_final,'finalPercentage',v_percent,'doctrinalConcerns',v_concerns);
end;
$$;
revoke execute on function public.server_finalize_doctrine_grading(uuid,uuid) from public,anon,authenticated;
grant execute on function public.server_finalize_doctrine_grading(uuid,uuid) to service_role;

create or replace function public.server_resolve_doctrine_red_review(p_attempt_id uuid,p_actor_user_id uuid,p_outcome text,p_notes text,p_required_essay_topics jsonb default '[]'::jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare v_attempt public.doctrine_attempts%rowtype; v_auth uuid;
begin
  select * into v_attempt from public.doctrine_attempts where id=p_attempt_id for update;
  if v_attempt.id is null or not app_private.actor_can_red_review_doctrine(p_actor_user_id,v_attempt.region_id) then raise exception 'Not authorized to resolve this doctrine review'; end if;
  if v_attempt.status<>'referred_to_red' then raise exception 'This doctrine attempt is not awaiting RED review'; end if;
  if p_outcome not in ('cleared','retake_authorized','clarification_required','not_aligned') then raise exception 'Invalid RED review outcome'; end if;
  insert into public.doctrine_red_reviews(attempt_id,red_user_id,outcome,notes) values(p_attempt_id,p_actor_user_id,p_outcome,nullif(trim(coalesce(p_notes,'')),''));
  if p_outcome='cleared' then update public.doctrine_attempts set status='completed',result_code='resolved_after_red',red_reviewed_at=now(),updated_at=now() where id=p_attempt_id;
  elsif p_outcome='retake_authorized' then
    if nullif(trim(coalesce(p_notes,'')),'') is null then raise exception 'A reason is required to authorize a retake'; end if;
    update public.doctrine_attempts set status='retake_authorized',result_code='retake_authorized',red_reviewed_at=now(),updated_at=now() where id=p_attempt_id;
    insert into public.doctrine_retake_authorizations(application_id,source_attempt_id,authorized_by,reason,required_essay_topics) values(v_attempt.application_id,p_attempt_id,p_actor_user_id,p_notes,coalesce(p_required_essay_topics,'[]'::jsonb)) returning id into v_auth;
  elsif p_outcome='clarification_required' then update public.doctrine_attempts set result_code='clarification_required',red_reviewed_at=now(),updated_at=now() where id=p_attempt_id;
  else update public.doctrine_attempts set status='completed',result_code='doctrinal_alignment_not_resolved',red_reviewed_at=now(),updated_at=now() where id=p_attempt_id;
  end if;
  if p_outcome<>'clarification_required' then update public.review_assignments set status='completed',completed_at=now() where application_id=v_attempt.application_id and kind='doctrinal_red_review' and status='pending'; end if;
  insert into public.audit_events(person_id,application_id,actor_user_id,action,details) values(v_attempt.person_id,v_attempt.application_id,p_actor_user_id,'doctrine_red_review_recorded',jsonb_build_object('attempt_id',p_attempt_id,'outcome',p_outcome,'retake_authorization_id',v_auth));
  return jsonb_build_object('outcome',p_outcome,'status',(select status from public.doctrine_attempts where id=p_attempt_id),'resultCode',(select result_code from public.doctrine_attempts where id=p_attempt_id));
end;
$$;
revoke execute on function public.server_resolve_doctrine_red_review(uuid,uuid,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.server_resolve_doctrine_red_review(uuid,uuid,text,text,jsonb) to service_role;

create or replace function public.server_create_oral_doctrine_attempt(p_application_id uuid,p_actor_user_id uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare v_app public.credential_applications%rowtype; v_version public.doctrine_assessment_versions%rowtype; v_latest public.doctrine_attempts%rowtype; v_num int; v_attempt uuid; v_policy record;
begin
  select * into v_app from public.credential_applications where id=p_application_id and workflow_state='active_pathway';
  if v_app.id is null or not app_private.actor_can_review_doctrine(p_actor_user_id,coalesce(v_app.region_id,v_app.suggested_region_id)) then raise exception 'Not authorized to create an oral doctrine assessment'; end if;
  if not exists(select 1 from public.reference_sets where application_id=v_app.id and status in ('in_progress','completed')) then raise exception 'References must be underway before doctrine opens'; end if;
  select * into v_version from public.doctrine_assessment_versions where status='active' order by effective_at desc nulls last,created_at desc limit 1;
  select * into v_latest from public.doctrine_attempts where application_id=v_app.id order by attempt_number desc limit 1;
  if v_latest.id is not null and v_latest.status not in ('retake_authorized','completed','cancelled') then raise exception 'This application already has an active doctrine attempt'; end if;
  if v_latest.id is not null and v_latest.status='completed' then raise exception 'A retake must be authorized before another doctrine attempt'; end if;
  v_num:=coalesce(v_latest.attempt_number,0)+1;
  select p.minimum_percent,p.minimum_points,p.policy_label into v_policy from public.doctrine_score_policies p where p.credential_type_id=v_app.credential_type_id and p.assessment_version_id=v_version.id and p.is_active order by p.effective_at desc limit 1;
  insert into public.doctrine_attempts(application_id,person_id,region_id,district_id,credential_type_id,assessment_version_id,attempt_number,prior_attempt_id,mode,status,started_at,expires_at,threshold_percent_snapshot,threshold_points_snapshot,threshold_policy_label_snapshot,created_by_user_id)
  values(v_app.id,v_app.person_id,coalesce(v_app.region_id,v_app.suggested_region_id),coalesce(v_app.district_id,v_app.suggested_district_id),v_app.credential_type_id,v_version.id,v_num,v_latest.id,'oral','in_progress',now(),null,v_policy.minimum_percent,v_policy.minimum_points,v_policy.policy_label,p_actor_user_id) returning id into v_attempt;
  insert into public.audit_events(person_id,application_id,actor_user_id,action,details) values(v_app.person_id,v_app.id,p_actor_user_id,'doctrine_attempt_started',jsonb_build_object('attempt_id',v_attempt,'attempt_number',v_num,'mode','oral','accommodation',true));
  return jsonb_build_object('attemptId',v_attempt,'status','in_progress','mode','oral');
end;
$$;
revoke execute on function public.server_create_oral_doctrine_attempt(uuid,uuid) from public,anon,authenticated;
grant execute on function public.server_create_oral_doctrine_attempt(uuid,uuid) to service_role;

create or replace function public.server_save_oral_doctrine_response(p_attempt_id uuid,p_question_id uuid,p_actor_user_id uuid,p_selected_option_keys text[] default '{}'::text[],p_essay_option_key text default null,p_essay_text text default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare v_attempt public.doctrine_attempts%rowtype;
begin
  select * into v_attempt from public.doctrine_attempts where id=p_attempt_id;
  if v_attempt.id is null or v_attempt.mode<>'oral' or v_attempt.status<>'in_progress' or not app_private.actor_can_review_doctrine(p_actor_user_id,v_attempt.region_id) then raise exception 'This oral assessment is not open for recording'; end if;
  insert into public.doctrine_responses(attempt_id,question_id,selected_option_keys,essay_option_key,essay_text,recorded_by_user_id)
  values(p_attempt_id,p_question_id,coalesce(p_selected_option_keys,'{}'::text[]),p_essay_option_key,p_essay_text,p_actor_user_id)
  on conflict(attempt_id,question_id) do update set selected_option_keys=excluded.selected_option_keys,essay_option_key=excluded.essay_option_key,essay_text=excluded.essay_text,recorded_by_user_id=p_actor_user_id,sealed_at=null;
  insert into public.audit_events(person_id,application_id,actor_user_id,action,details) values(v_attempt.person_id,v_attempt.application_id,p_actor_user_id,'doctrine_oral_response_saved',jsonb_build_object('attempt_id',p_attempt_id,'question_id',p_question_id));
  return jsonb_build_object('saved',true);
end;
$$;
revoke execute on function public.server_save_oral_doctrine_response(uuid,uuid,uuid,text[],text,text) from public,anon,authenticated;
grant execute on function public.server_save_oral_doctrine_response(uuid,uuid,uuid,text[],text,text) to service_role;

create or replace function public.current_staff_doctrine_queue()
returns jsonb language sql stable security invoker set search_path='' as $$
  with eligible as (
    select a.id application_id,a.display_id,a.person_id,coalesce(a.region_id,a.suggested_region_id) region_id,coalesce(a.district_id,a.suggested_district_id) district_id,ct.name credential_type,p.legal_name,p.preferred_name
    from public.credential_applications a join public.people p on p.id=a.person_id join public.credential_types ct on ct.id=a.credential_type_id join public.reference_sets rs on rs.application_id=a.id and rs.status in ('in_progress','completed')
    where a.workflow_state='active_pathway' and app_private.user_can_review_doctrine(coalesce(a.region_id,a.suggested_region_id))
  ), latest as (
    select distinct on(application_id) * from public.doctrine_attempts order by application_id,attempt_number desc
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'applicationId',e.application_id,'displayId',e.display_id,'applicantName',coalesce(nullif(e.preferred_name,''),nullif(e.legal_name,''),'Applicant'),'credentialType',e.credential_type,
    'attemptId',l.id,'attemptNumber',l.attempt_number,'mode',l.mode,'status',coalesce(l.status,'not_started'),'submittedAt',l.submitted_at,
    'objectiveScore',l.objective_score,'essayScore',l.essay_score,'finalScore',l.final_score,'finalPercentage',l.final_percentage,'resultCode',coalesce(l.result_code,'pending'),
    'gradedEssayCount',coalesce((select count(*) from public.doctrine_essay_reviews er where er.attempt_id=l.id),0),
    'essayCount',coalesce((select count(*) from public.doctrine_questions q where q.assessment_version_id=l.assessment_version_id and q.question_type='essay'),8),
    'concernCount',coalesce((select count(*) from public.doctrine_essay_reviews er where er.attempt_id=l.id and er.doctrinal_concern),0)
  ) order by case coalesce(l.status,'not_started') when 'referred_to_red' then 1 when 'awaiting_grading' then 2 when 'grading_in_progress' then 3 when 'in_progress' then 4 else 5 end,e.display_id),'[]'::jsonb) from eligible e left join latest l on l.application_id=e.application_id;
$$;
revoke execute on function public.current_staff_doctrine_queue() from public,anon;
grant execute on function public.current_staff_doctrine_queue() to authenticated;

create or replace function public.current_staff_doctrine_attempt(p_attempt_id uuid)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare v_attempt public.doctrine_attempts%rowtype; v_name text; v_display text; v_type text;
begin
  select * into v_attempt from public.doctrine_attempts where id=p_attempt_id;
  if v_attempt.id is null or not app_private.user_can_review_doctrine(v_attempt.region_id) then return null; end if;
  select coalesce(nullif(p.preferred_name,''),nullif(p.legal_name,''),'Applicant'),a.display_id,ct.name into v_name,v_display,v_type from public.credential_applications a join public.people p on p.id=a.person_id join public.credential_types ct on ct.id=a.credential_type_id where a.id=v_attempt.application_id;
  return jsonb_build_object(
    'attemptId',v_attempt.id,'applicationId',v_attempt.application_id,'displayId',v_display,'applicantName',v_name,'credentialType',v_type,
    'attemptNumber',v_attempt.attempt_number,'mode',v_attempt.mode,'status',v_attempt.status,'startedAt',v_attempt.started_at,'expiresAt',v_attempt.expires_at,'submittedAt',v_attempt.submitted_at,
    'objectiveScore',v_attempt.objective_score,'essayScore',v_attempt.essay_score,'finalScore',v_attempt.final_score,'finalPercentage',v_attempt.final_percentage,
    'thresholdPercent',v_attempt.threshold_percent_snapshot,'thresholdPoints',v_attempt.threshold_points_snapshot,'thresholdPolicyLabel',v_attempt.threshold_policy_label_snapshot,'resultCode',v_attempt.result_code,
    'questions',coalesce((select jsonb_agg(jsonb_build_object(
      'id',q.id,'questionKey',q.question_key,'topicKey',q.topic_key,'topicLabel',q.topic_label,'sortOrder',q.sort_order,'questionType',q.question_type,'prompt',q.prompt,'expectedSelectionCount',q.expected_selection_count,'selectionLimit',q.selection_limit,'maxPoints',q.max_points,
      'options',(select coalesce(jsonb_agg(jsonb_build_object('key',o.option_key,'text',o.option_text,'sortOrder',o.sort_order) order by o.sort_order),'[]'::jsonb) from public.doctrine_question_options o where o.question_id=q.id),
      'response',(select jsonb_build_object('selectedOptionKeys',r.selected_option_keys,'essayOptionKey',r.essay_option_key,'essayText',coalesce(r.essay_text,''),'savedAt',r.saved_at) from public.doctrine_responses r where r.attempt_id=v_attempt.id and r.question_id=q.id),
      'correctOptionKeys',case when q.question_type='objective' then (select to_jsonb(k.correct_option_keys) from public.doctrine_scoring_keys k where k.question_id=q.id) else null end,
      'objectiveScore',case when q.question_type='objective' then (select jsonb_build_object('pointsAwarded',s.points_awarded,'correctSelectedCount',s.correct_selected_count,'selectedCount',s.selected_count,'extraSelectionCount',s.extra_selection_count) from public.doctrine_objective_scores s where s.attempt_id=v_attempt.id and s.question_id=q.id) else null end,
      'rubric',case when q.question_type='essay' then (select er.rubric_text from public.doctrine_responses r join public.doctrine_essay_rubrics er on er.question_id=q.id and er.option_key=r.essay_option_key where r.attempt_id=v_attempt.id and r.question_id=q.id) else null end,
      'review',case when q.question_type='essay' then (select jsonb_build_object('score',e.score,'graderNote',coalesce(e.grader_note,''),'doctrinalConcern',e.doctrinal_concern,'concernNote',coalesce(e.concern_note,''),'graderUserId',e.grader_user_id,'gradedAt',e.graded_at) from public.doctrine_essay_reviews e where e.attempt_id=v_attempt.id and e.question_id=q.id) else null end
    ) order by q.sort_order) from public.doctrine_questions q where q.assessment_version_id=v_attempt.assessment_version_id),'[]'::jsonb),
    'redReviews',coalesce((select jsonb_agg(jsonb_build_object('outcome',rr.outcome,'notes',coalesce(rr.notes,''),'reviewedAt',rr.reviewed_at,'redUserId',rr.red_user_id) order by rr.reviewed_at desc) from public.doctrine_red_reviews rr where rr.attempt_id=v_attempt.id),'[]'::jsonb)
  );
end;
$$;
revoke execute on function public.current_staff_doctrine_attempt(uuid) from public,anon;
grant execute on function public.current_staff_doctrine_attempt(uuid) to authenticated;

create or replace function app_private.expire_doctrine_attempts()
returns integer language plpgsql security definer set search_path='' as $$
declare r record; v_count int:=0;
begin
  for r in select id from public.doctrine_attempts where mode='written' and status='in_progress' and expires_at<=now() for update skip locked loop
    perform app_private.doctrine_finalize_submission(r.id,'timeout'); v_count:=v_count+1;
  end loop;
  return v_count;
end;
$$;
revoke execute on function app_private.expire_doctrine_attempts() from public,anon,authenticated;

select cron.schedule('doctrine-auto-submit','1 minute','select app_private.expire_doctrine_attempts();');

create or replace function public.current_staff_context()
returns jsonb language sql stable security invoker set search_path='' as $$
  select case when count(ra.id)=0 then null else jsonb_build_object(
    'userId',(select auth.uid()),'email',max(ua.email),
    'roles',jsonb_agg(jsonb_build_object('role',ra.role_key,'regionId',ra.region_id,'districtId',ra.district_id) order by ra.role_key)
  ) end
  from public.user_accounts ua join public.role_assignments ra on ra.user_id=ua.id
  where ua.id=(select auth.uid()) and ra.starts_at<=current_date and (ra.ends_at is null or ra.ends_at>=current_date)
    and ra.role_key in ('national_administrator','credentialing_manager','red','regional_administrator','district_director','interview_coordinator','doctrinal_reviewer');
$$;
revoke execute on function public.current_staff_context() from public,anon;
grant execute on function public.current_staff_context() to authenticated;