create or replace function app_private.doctrine_validate_response()
returns trigger language plpgsql set search_path='' as $$
declare
  v_type text; v_version uuid; v_limit int; v_option_count int; v_valid_count int;
begin
  select q.question_type,q.assessment_version_id,q.selection_limit into v_type,v_version,v_limit
  from public.doctrine_questions q where q.id=new.question_id;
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

create or replace function app_private.doctrine_attempt_is_complete(p_attempt_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
  with a as (select assessment_version_id from public.doctrine_attempts where id=p_attempt_id),
  q as (select q.id,q.question_type,q.expected_selection_count from public.doctrine_questions q join a on a.assessment_version_id=q.assessment_version_id),
  r as (select dr.* from public.doctrine_responses dr where dr.attempt_id=p_attempt_id)
  select not exists (
    select 1 from q left join r on r.question_id=q.id
    where (q.question_type='objective' and coalesce(cardinality(r.selected_option_keys),0)<>coalesce(q.expected_selection_count,0))
       or (q.question_type='essay' and (r.essay_option_key is null or nullif(trim(coalesce(r.essay_text,'')),'') is null))
  );
$$;
revoke execute on function app_private.doctrine_attempt_is_complete(uuid) from public,anon,authenticated;
grant execute on function app_private.doctrine_attempt_is_complete(uuid) to service_role;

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
    'attempt',case when v_attempt.id is null then null else jsonb_build_object('id',v_attempt.id,'attemptNumber',v_attempt.attempt_number,'mode',v_attempt.mode,'status',v_attempt.status,'startedAt',v_attempt.started_at,'expiresAt',v_attempt.expires_at,'submittedAt',v_attempt.submitted_at,'resultCode',v_attempt.result_code) end,
    'history',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'attemptNumber',a.attempt_number,'mode',a.mode,'status',a.status,'startedAt',a.started_at,'submittedAt',a.submitted_at,'resultCode',a.result_code) order by a.attempt_number desc) from public.doctrine_attempts a where a.application_id=v_app),'[]'::jsonb),
    'assessment',case when v_attempt.id is null or v_attempt.status<>'in_progress' or (v_attempt.expires_at is not null and v_attempt.expires_at<=now()) then null else (
      select jsonb_build_object('versionKey',v.version_key,'title',v.title,'instructions',v.instructions,'honorStatement',v.honor_statement,'timeLimitMinutes',v.time_limit_minutes,'allowBible',v.allow_bible,
        'questions',coalesce(jsonb_agg(jsonb_build_object('id',q.id,'questionKey',q.question_key,'topicKey',q.topic_key,'topicLabel',q.topic_label,'sortOrder',q.sort_order,'questionType',q.question_type,'prompt',q.prompt,'expectedSelectionCount',q.expected_selection_count,'selectionLimit',q.selection_limit,'maxPoints',q.max_points,
          'options',(select coalesce(jsonb_agg(jsonb_build_object('key',o.option_key,'text',o.option_text,'sortOrder',o.sort_order) order by o.sort_order),'[]'::jsonb) from public.doctrine_question_options o where o.question_id=q.id),
          'response',(select jsonb_build_object('selectedOptionKeys',r.selected_option_keys,'essayOptionKey',r.essay_option_key,'essayText',coalesce(r.essay_text,''),'savedAt',r.saved_at) from public.doctrine_responses r where r.attempt_id=v_attempt.id and r.question_id=q.id)) order by q.sort_order),'[]'::jsonb)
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
  if not exists(select 1 from public.doctrine_attempts a where a.id=p_attempt_id and app_private.is_application_owner(a.application_id) and a.mode='written' and a.status='in_progress' and a.expires_at>now()) then raise exception 'This assessment attempt is not open for editing'; end if;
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
  if not exists(select 1 from public.review_assignments where application_id=v_attempt.application_id and kind='doctrinal_review' and status='pending') then insert into public.review_assignments(application_id,kind,assignee_user_id,status) values(v_attempt.application_id,'doctrinal_review',v_reviewer,'pending'); end if;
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
  if p_submission_reason='applicant' and v_attempt.expires_at>now() and not app_private.doctrine_attempt_is_complete(p_attempt_id) then raise exception 'Complete all 21 objective questions and all 8 essay responses before submitting'; end if;
  if p_submission_reason='staff_oral' and not app_private.doctrine_attempt_is_complete(p_attempt_id) then raise exception 'Complete every objective and essay response before submitting the oral assessment'; end if;
  return app_private.doctrine_finalize_submission(p_attempt_id,p_submission_reason);
end;
$$;
revoke execute on function public.server_submit_doctrine_attempt(uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.server_submit_doctrine_attempt(uuid,uuid,uuid,text) to service_role;
