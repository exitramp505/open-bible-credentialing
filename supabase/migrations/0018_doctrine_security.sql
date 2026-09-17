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
    where a.assessment_version_id=doctrine_assessment_versions.id and app_private.is_application_owner(a.application_id)
  )
);
create policy doctrine_questions_select on public.doctrine_questions for select to authenticated using (
  app_private.user_is_doctrine_staff() or exists (
    select 1 from public.doctrine_attempts a
    where a.assessment_version_id=doctrine_questions.assessment_version_id and app_private.is_application_owner(a.application_id)
      and a.status='in_progress' and (a.expires_at is null or a.expires_at>now())
  )
);
create policy doctrine_options_select on public.doctrine_question_options for select to authenticated using (
  app_private.user_is_doctrine_staff() or exists (
    select 1 from public.doctrine_questions q join public.doctrine_attempts a on a.assessment_version_id=q.assessment_version_id
    where q.id=doctrine_question_options.question_id and app_private.is_application_owner(a.application_id)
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
  exists (select 1 from public.doctrine_attempts a where a.id=doctrine_responses.attempt_id and (
    app_private.is_application_owner(a.application_id) or app_private.user_can_review_doctrine(a.region_id)
  ))
);
create policy doctrine_responses_insert on public.doctrine_responses for insert to authenticated with check (
  exists (select 1 from public.doctrine_attempts a join public.doctrine_questions q on q.id=doctrine_responses.question_id
    where a.id=doctrine_responses.attempt_id and q.assessment_version_id=a.assessment_version_id
      and app_private.is_application_owner(a.application_id) and a.mode='written' and a.status='in_progress' and a.expires_at>now())
);
create policy doctrine_responses_update on public.doctrine_responses for update to authenticated using (
  exists (select 1 from public.doctrine_attempts a where a.id=doctrine_responses.attempt_id
    and app_private.is_application_owner(a.application_id) and a.mode='written' and a.status='in_progress'
    and a.expires_at>now() and doctrine_responses.sealed_at is null)
) with check (
  exists (select 1 from public.doctrine_attempts a join public.doctrine_questions q on q.id=doctrine_responses.question_id
    where a.id=doctrine_responses.attempt_id and q.assessment_version_id=a.assessment_version_id
      and app_private.is_application_owner(a.application_id) and a.mode='written' and a.status='in_progress' and a.expires_at>now())
);
create policy doctrine_objective_staff_select on public.doctrine_objective_scores for select to authenticated using (
  exists (select 1 from public.doctrine_attempts a where a.id=doctrine_objective_scores.attempt_id and app_private.user_can_review_doctrine(a.region_id))
);
create policy doctrine_essay_reviews_staff_select on public.doctrine_essay_reviews for select to authenticated using (
  exists (select 1 from public.doctrine_attempts a where a.id=doctrine_essay_reviews.attempt_id and app_private.user_can_review_doctrine(a.region_id))
);
create policy doctrine_red_reviews_staff_select on public.doctrine_red_reviews for select to authenticated using (
  exists (select 1 from public.doctrine_attempts a where a.id=doctrine_red_reviews.attempt_id and app_private.user_can_review_doctrine(a.region_id))
);
create policy doctrine_retake_staff_select on public.doctrine_retake_authorizations for select to authenticated using (
  exists (select 1 from public.credential_applications a where a.id=doctrine_retake_authorizations.application_id and app_private.user_can_review_doctrine(coalesce(a.region_id,a.suggested_region_id)))
);
