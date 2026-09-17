drop policy if exists doctrine_questions_select on public.doctrine_questions;
create policy doctrine_questions_select on public.doctrine_questions for select to authenticated using (
  app_private.user_is_doctrine_staff() or exists (
    select 1 from public.doctrine_attempts a
    where a.assessment_version_id=doctrine_questions.assessment_version_id
      and app_private.is_application_owner(a.application_id)
      and a.status='in_progress'
      and (a.expires_at is null or a.expires_at>now())
  )
);

create or replace function app_private.doctrine_attempt_is_complete(p_attempt_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
  with a as (
    select assessment_version_id from public.doctrine_attempts where id=p_attempt_id
  ), q as (
    select q.id,q.question_type,q.expected_selection_count
    from public.doctrine_questions q join a on a.assessment_version_id=q.assessment_version_id
  ), r as (
    select dr.* from public.doctrine_responses dr where dr.attempt_id=p_attempt_id
  )
  select not exists (
    select 1 from q left join r on r.question_id=q.id
    where (q.question_type='objective' and coalesce(cardinality(r.selected_option_keys),0)<>coalesce(q.expected_selection_count,0))
       or (q.question_type='essay' and (r.essay_option_key is null or nullif(trim(coalesce(r.essay_text,'')),'') is null))
  );
$$;
revoke execute on function app_private.doctrine_attempt_is_complete(uuid) from public,anon,authenticated;
grant execute on function app_private.doctrine_attempt_is_complete(uuid) to service_role;

create or replace function public.server_submit_doctrine_attempt(p_attempt_id uuid,p_user_id uuid default null,p_actor_user_id uuid default null,p_submission_reason text default 'applicant')
returns jsonb language plpgsql security invoker set search_path='' as $$
declare v_attempt public.doctrine_attempts%rowtype;
begin
  select * into v_attempt from public.doctrine_attempts where id=p_attempt_id;
  if v_attempt.id is null then raise exception 'Doctrine attempt not found'; end if;
  if p_user_id is not null and not exists(select 1 from public.people p where p.id=v_attempt.person_id and p.user_id=p_user_id) then raise exception 'Doctrine attempt not found'; end if;
  if p_actor_user_id is not null and not app_private.actor_can_review_doctrine(p_actor_user_id,v_attempt.region_id) then raise exception 'Not authorized to submit this doctrine attempt'; end if;
  if v_attempt.mode='oral' and p_actor_user_id is null then raise exception 'Oral attempts must be submitted by credentialing staff'; end if;
  if p_submission_reason='applicant' and v_attempt.expires_at>now() and not app_private.doctrine_attempt_is_complete(p_attempt_id) then
    raise exception 'Complete all 21 objective questions and all 8 essay responses before submitting';
  end if;
  if p_submission_reason='staff_oral' and not app_private.doctrine_attempt_is_complete(p_attempt_id) then
    raise exception 'Complete every objective and essay response before submitting the oral assessment';
  end if;
  return app_private.doctrine_finalize_submission(p_attempt_id,p_submission_reason);
end;
$$;
revoke execute on function public.server_submit_doctrine_attempt(uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.server_submit_doctrine_attempt(uuid,uuid,uuid,text) to service_role;

create or replace function public.server_create_oral_doctrine_attempt(p_application_id uuid,p_actor_user_id uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare v_app public.credential_applications%rowtype; v_version public.doctrine_assessment_versions%rowtype; v_latest public.doctrine_attempts%rowtype; v_num int; v_attempt uuid; v_policy record; v_retake uuid;
begin
  select * into v_app from public.credential_applications where id=p_application_id and workflow_state='active_pathway';
  if v_app.id is null or not app_private.actor_can_review_doctrine(p_actor_user_id,coalesce(v_app.region_id,v_app.suggested_region_id)) then raise exception 'Not authorized to create an oral doctrine assessment'; end if;
  if not exists(select 1 from public.reference_sets where application_id=v_app.id and status in ('in_progress','completed')) then raise exception 'References must be underway before doctrine opens'; end if;
  select * into v_version from public.doctrine_assessment_versions where status='active' order by effective_at desc nulls last,created_at desc limit 1;
  if v_version.id is null then raise exception 'No doctrine assessment is currently active'; end if;
  select * into v_latest from public.doctrine_attempts where application_id=v_app.id order by attempt_number desc limit 1;
  if v_latest.id is not null and v_latest.status not in ('retake_authorized','completed','cancelled') then raise exception 'This application already has an active doctrine attempt'; end if;
  if v_latest.id is not null and v_latest.status='completed' then raise exception 'A retake must be authorized before another doctrine attempt'; end if;
  if v_latest.id is not null and v_latest.status='retake_authorized' then
    select id into v_retake from public.doctrine_retake_authorizations where source_attempt_id=v_latest.id and status='active' order by created_at desc limit 1;
    if v_retake is null then raise exception 'Retake authorization is missing'; end if;
  end if;
  v_num:=coalesce(v_latest.attempt_number,0)+1;
  select p.minimum_percent,p.minimum_points,p.policy_label into v_policy from public.doctrine_score_policies p where p.credential_type_id=v_app.credential_type_id and p.assessment_version_id=v_version.id and p.is_active order by p.effective_at desc limit 1;
  insert into public.doctrine_attempts(application_id,person_id,region_id,district_id,credential_type_id,assessment_version_id,attempt_number,prior_attempt_id,mode,status,started_at,expires_at,threshold_percent_snapshot,threshold_points_snapshot,threshold_policy_label_snapshot,created_by_user_id)
  values(v_app.id,v_app.person_id,coalesce(v_app.region_id,v_app.suggested_region_id),coalesce(v_app.district_id,v_app.suggested_district_id),v_app.credential_type_id,v_version.id,v_num,v_latest.id,'oral','in_progress',now(),null,v_policy.minimum_percent,v_policy.minimum_points,v_policy.policy_label,p_actor_user_id) returning id into v_attempt;
  if v_retake is not null then update public.doctrine_retake_authorizations set status='used',used_at=now() where id=v_retake; end if;
  insert into public.audit_events(person_id,application_id,actor_user_id,action,details) values(v_app.person_id,v_app.id,p_actor_user_id,'doctrine_attempt_started',jsonb_build_object('attempt_id',v_attempt,'attempt_number',v_num,'mode','oral','accommodation',true));
  return jsonb_build_object('attemptId',v_attempt,'status','in_progress','mode','oral');
end;
$$;
revoke execute on function public.server_create_oral_doctrine_attempt(uuid,uuid) from public,anon,authenticated;
grant execute on function public.server_create_oral_doctrine_attempt(uuid,uuid) to service_role;
