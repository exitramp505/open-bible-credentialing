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
  ), latest as (select distinct on(application_id) * from public.doctrine_attempts order by application_id,attempt_number desc)
  select coalesce(jsonb_agg(jsonb_build_object(
    'applicationId',e.application_id,'displayId',e.display_id,'applicantName',coalesce(nullif(e.preferred_name,''),nullif(e.legal_name,''),'Applicant'),'credentialType',e.credential_type,
    'attemptId',l.id,'attemptNumber',l.attempt_number,'mode',l.mode,'status',coalesce(l.status,'not_started'),'submittedAt',l.submitted_at,
    'objectiveScore',l.objective_score,'essayScore',l.essay_score,'finalScore',l.final_score,'finalPercentage',l.final_percentage,'resultCode',coalesce(l.result_code,'pending'),
    'gradedEssayCount',coalesce((select count(*) from public.doctrine_essay_reviews er where er.attempt_id=l.id),0),
    'essayCount',coalesce((select count(*) from public.doctrine_questions q where q.assessment_version_id=l.assessment_version_id and q.question_type='essay'),8),
    'concernCount',coalesce((select count(*) from public.doctrine_essay_reviews er where er.attempt_id=l.id and er.doctrinal_concern),0)
  ) order by case coalesce(l.status,'not_started') when 'referred_to_red' then 1 when 'awaiting_grading' then 2 when 'grading_in_progress' then 3 when 'in_progress' then 4 else 5 end,e.display_id),'[]'::jsonb)
  from eligible e left join latest l on l.application_id=e.application_id;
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
    'questions',coalesce((select jsonb_agg(jsonb_build_object('id',q.id,'questionKey',q.question_key,'topicKey',q.topic_key,'topicLabel',q.topic_label,'sortOrder',q.sort_order,'questionType',q.question_type,'prompt',q.prompt,'expectedSelectionCount',q.expected_selection_count,'selectionLimit',q.selection_limit,'maxPoints',q.max_points,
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
select cron.unschedule(jobid) from cron.job where jobname='doctrine-auto-submit';
select cron.schedule('doctrine-auto-submit','* * * * *','select app_private.expire_doctrine_attempts();');

create or replace function public.current_staff_context()
returns jsonb language sql stable security invoker set search_path='' as $$
  select case when count(ra.id)=0 then null else jsonb_build_object('userId',(select auth.uid()),'email',max(ua.email),'roles',jsonb_agg(jsonb_build_object('role',ra.role_key,'regionId',ra.region_id,'districtId',ra.district_id) order by ra.role_key)) end
  from public.user_accounts ua join public.role_assignments ra on ra.user_id=ua.id
  where ua.id=(select auth.uid()) and ra.starts_at<=current_date and (ra.ends_at is null or ra.ends_at>=current_date)
    and ra.role_key in ('national_administrator','credentialing_manager','red','regional_administrator','district_director','interview_coordinator','doctrinal_reviewer');
$$;
revoke execute on function public.current_staff_context() from public,anon;
grant execute on function public.current_staff_context() to authenticated;
