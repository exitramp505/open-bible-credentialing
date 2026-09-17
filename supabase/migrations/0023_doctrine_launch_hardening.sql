create index if not exists doctrine_attempts_created_by_user_idx on public.doctrine_attempts(created_by_user_id) where created_by_user_id is not null;
create index if not exists doctrine_attempts_district_idx on public.doctrine_attempts(district_id) where district_id is not null;
create index if not exists doctrine_score_policies_version_idx on public.doctrine_score_policies(assessment_version_id);

revoke all on public.doctrine_assessment_versions, public.doctrine_questions, public.doctrine_question_options,
  public.doctrine_scoring_keys, public.doctrine_essay_rubrics, public.doctrine_score_policies,
  public.doctrine_attempts, public.doctrine_responses, public.doctrine_objective_scores,
  public.doctrine_essay_reviews, public.doctrine_red_reviews, public.doctrine_retake_authorizations
from authenticated;
grant all on public.doctrine_assessment_versions, public.doctrine_questions, public.doctrine_question_options,
  public.doctrine_scoring_keys, public.doctrine_essay_rubrics, public.doctrine_score_policies,
  public.doctrine_attempts, public.doctrine_responses, public.doctrine_objective_scores,
  public.doctrine_essay_reviews, public.doctrine_red_reviews, public.doctrine_retake_authorizations to service_role;

create or replace function public.current_applicant_doctrine_context()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  v_uid uuid := (select auth.uid());
  v_app uuid; v_attempt public.doctrine_attempts%rowtype; v_can_start boolean:=false; v_ref_status text; v_active_version uuid;
begin
  if v_uid is null then raise exception 'Authentication required'; end if;
  select a.id into v_app from public.credential_applications a join public.people p on p.id=a.person_id
  where p.user_id=v_uid and a.workflow_state='active_pathway' order by a.created_at desc limit 1;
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
returns timestamptz language plpgsql security definer set search_path='' as $$
declare v_uid uuid := (select auth.uid()); v_saved timestamptz;
begin
  if v_uid is null then raise exception 'Authentication required'; end if;
  if not exists(select 1 from public.doctrine_attempts a join public.people p on p.id=a.person_id where a.id=p_attempt_id and p.user_id=v_uid and a.mode='written' and a.status='in_progress' and a.expires_at>now()) then raise exception 'This assessment attempt is not open for editing'; end if;
  if not exists(select 1 from public.doctrine_attempts a join public.doctrine_questions q on q.id=p_question_id where a.id=p_attempt_id and q.assessment_version_id=a.assessment_version_id) then raise exception 'Question does not belong to this assessment attempt'; end if;
  insert into public.doctrine_responses(attempt_id,question_id,selected_option_keys,essay_option_key,essay_text)
  values(p_attempt_id,p_question_id,coalesce(p_selected_option_keys,'{}'::text[]),p_essay_option_key,p_essay_text)
  on conflict(attempt_id,question_id) do update set selected_option_keys=excluded.selected_option_keys,essay_option_key=excluded.essay_option_key,essay_text=excluded.essay_text
  returning saved_at into v_saved;
  return v_saved;
end;
$$;
revoke execute on function public.save_applicant_doctrine_response(uuid,uuid,text[],text,text) from public,anon;
grant execute on function public.save_applicant_doctrine_response(uuid,uuid,text[],text,text) to authenticated;

create or replace function public.current_staff_doctrine_queue()
returns jsonb language sql stable security definer set search_path='' as $$
  with eligible as (
    select a.id application_id,a.display_id,a.person_id,coalesce(a.region_id,a.suggested_region_id) region_id,coalesce(a.district_id,a.suggested_district_id) district_id,ct.name credential_type,p.legal_name,p.preferred_name
    from public.credential_applications a join public.people p on p.id=a.person_id join public.credential_types ct on ct.id=a.credential_type_id join public.reference_sets rs on rs.application_id=a.id and rs.status in ('in_progress','completed')
    where a.workflow_state='active_pathway' and app_private.user_can_review_doctrine(coalesce(a.region_id,a.suggested_region_id))
  ), latest as (select distinct on(application_id) * from public.doctrine_attempts order by application_id,attempt_number desc)
  select coalesce(jsonb_agg(jsonb_build_object('applicationId',e.application_id,'displayId',e.display_id,'applicantName',coalesce(nullif(e.preferred_name,''),nullif(e.legal_name,''),'Applicant'),'credentialType',e.credential_type,'attemptId',l.id,'attemptNumber',l.attempt_number,'mode',l.mode,'status',coalesce(l.status,'not_started'),'submittedAt',l.submitted_at,'objectiveScore',l.objective_score,'essayScore',l.essay_score,'finalScore',l.final_score,'finalPercentage',l.final_percentage,'resultCode',coalesce(l.result_code,'pending'),'gradedEssayCount',coalesce((select count(*) from public.doctrine_essay_reviews er where er.attempt_id=l.id),0),'essayCount',coalesce((select count(*) from public.doctrine_questions q where q.assessment_version_id=l.assessment_version_id and q.question_type='essay'),8),'concernCount',coalesce((select count(*) from public.doctrine_essay_reviews er where er.attempt_id=l.id and er.doctrinal_concern),0)) order by case coalesce(l.status,'not_started') when 'referred_to_red' then 1 when 'awaiting_grading' then 2 when 'grading_in_progress' then 3 when 'in_progress' then 4 else 5 end,e.display_id),'[]'::jsonb)
  from eligible e left join latest l on l.application_id=e.application_id;
$$;
revoke execute on function public.current_staff_doctrine_queue() from public,anon;
grant execute on function public.current_staff_doctrine_queue() to authenticated;

create or replace function public.current_staff_doctrine_attempt(p_attempt_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_attempt public.doctrine_attempts%rowtype; v_name text; v_display text; v_type text;
begin
  if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
  select * into v_attempt from public.doctrine_attempts where id=p_attempt_id;
  if v_attempt.id is null or not app_private.user_can_review_doctrine(v_attempt.region_id) then return null; end if;
  select coalesce(nullif(p.preferred_name,''),nullif(p.legal_name,''),'Applicant'),a.display_id,ct.name into v_name,v_display,v_type from public.credential_applications a join public.people p on p.id=a.person_id join public.credential_types ct on ct.id=a.credential_type_id where a.id=v_attempt.application_id;
  return jsonb_build_object('attemptId',v_attempt.id,'applicationId',v_attempt.application_id,'displayId',v_display,'applicantName',v_name,'credentialType',v_type,'attemptNumber',v_attempt.attempt_number,'mode',v_attempt.mode,'status',v_attempt.status,'startedAt',v_attempt.started_at,'expiresAt',v_attempt.expires_at,'submittedAt',v_attempt.submitted_at,'objectiveScore',v_attempt.objective_score,'essayScore',v_attempt.essay_score,'finalScore',v_attempt.final_score,'finalPercentage',v_attempt.final_percentage,'thresholdPercent',v_attempt.threshold_percent_snapshot,'thresholdPoints',v_attempt.threshold_points_snapshot,'thresholdPolicyLabel',v_attempt.threshold_policy_label_snapshot,'resultCode',v_attempt.result_code,
    'questions',coalesce((select jsonb_agg(jsonb_build_object('id',q.id,'questionKey',q.question_key,'topicKey',q.topic_key,'topicLabel',q.topic_label,'sortOrder',q.sort_order,'questionType',q.question_type,'prompt',q.prompt,'expectedSelectionCount',q.expected_selection_count,'selectionLimit',q.selection_limit,'maxPoints',q.max_points,'options',(select coalesce(jsonb_agg(jsonb_build_object('key',o.option_key,'text',o.option_text,'sortOrder',o.sort_order) order by o.sort_order),'[]'::jsonb) from public.doctrine_question_options o where o.question_id=q.id),'response',(select jsonb_build_object('selectedOptionKeys',r.selected_option_keys,'essayOptionKey',r.essay_option_key,'essayText',coalesce(r.essay_text,''),'savedAt',r.saved_at) from public.doctrine_responses r where r.attempt_id=v_attempt.id and r.question_id=q.id),'correctOptionKeys',case when q.question_type='objective' then (select to_jsonb(k.correct_option_keys) from public.doctrine_scoring_keys k where k.question_id=q.id) else null end,'objectiveScore',case when q.question_type='objective' then (select jsonb_build_object('pointsAwarded',s.points_awarded,'correctSelectedCount',s.correct_selected_count,'selectedCount',s.selected_count,'extraSelectionCount',s.extra_selection_count) from public.doctrine_objective_scores s where s.attempt_id=v_attempt.id and s.question_id=q.id) else null end,'rubric',case when q.question_type='essay' then (select er.rubric_text from public.doctrine_responses r join public.doctrine_essay_rubrics er on er.question_id=q.id and er.option_key=r.essay_option_key where r.attempt_id=v_attempt.id and r.question_id=q.id) else null end,'review',case when q.question_type='essay' then (select jsonb_build_object('score',e.score,'graderNote',coalesce(e.grader_note,''),'doctrinalConcern',e.doctrinal_concern,'concernNote',coalesce(e.concern_note,''),'graderUserId',e.grader_user_id,'gradedAt',e.graded_at) from public.doctrine_essay_reviews e where e.attempt_id=v_attempt.id and e.question_id=q.id) else null end) order by q.sort_order) from public.doctrine_questions q where q.assessment_version_id=v_attempt.assessment_version_id),'[]'::jsonb),
    'redReviews',coalesce((select jsonb_agg(jsonb_build_object('outcome',rr.outcome,'notes',coalesce(rr.notes,''),'reviewedAt',rr.reviewed_at,'redUserId',rr.red_user_id) order by rr.reviewed_at desc) from public.doctrine_red_reviews rr where rr.attempt_id=v_attempt.id),'[]'::jsonb));
end;
$$;
revoke execute on function public.current_staff_doctrine_attempt(uuid) from public,anon;
grant execute on function public.current_staff_doctrine_attempt(uuid) to authenticated;

create or replace function public.server_submit_doctrine_attempt(p_attempt_id uuid,p_user_id uuid default null,p_actor_user_id uuid default null,p_submission_reason text default 'applicant')
returns jsonb language plpgsql security invoker set search_path='' as $$
declare v_attempt public.doctrine_attempts%rowtype;
begin
  select * into v_attempt from public.doctrine_attempts where id=p_attempt_id;
  if v_attempt.id is null then raise exception 'Doctrine attempt not found'; end if;
  if p_user_id is not null and not exists(select 1 from public.people p where p.id=v_attempt.person_id and p.user_id=p_user_id) then raise exception 'Doctrine attempt not found'; end if;
  if p_actor_user_id is not null and not app_private.actor_can_review_doctrine(p_actor_user_id,v_attempt.region_id) then raise exception 'Not authorized to submit this doctrine attempt'; end if;
  if v_attempt.mode='oral' and p_actor_user_id is null then raise exception 'Oral attempts must be submitted by credentialing staff'; end if;
  if p_submission_reason='timeout' and (p_user_id is null or v_attempt.mode<>'written' or v_attempt.expires_at is null or v_attempt.expires_at>now()) then raise exception 'This doctrine attempt has not expired'; end if;
  if p_submission_reason='applicant' and v_attempt.expires_at>now() and not app_private.doctrine_attempt_is_complete(p_attempt_id) then raise exception 'Complete all 21 objective questions and all 8 essay responses before submitting'; end if;
  if p_submission_reason='staff_oral' and not app_private.doctrine_attempt_is_complete(p_attempt_id) then raise exception 'Complete every objective and essay response before submitting the oral assessment'; end if;
  return app_private.doctrine_finalize_submission(p_attempt_id,p_submission_reason);
end;
$$;
revoke execute on function public.server_submit_doctrine_attempt(uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.server_submit_doctrine_attempt(uuid,uuid,uuid,text) to service_role;

alter table public.doctrine_essay_reviews alter column essay_option_key drop not null;
create or replace function public.server_save_doctrine_essay_review(p_attempt_id uuid,p_question_id uuid,p_actor_user_id uuid,p_score int,p_grader_note text,p_doctrinal_concern boolean,p_concern_note text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare v_attempt public.doctrine_attempts%rowtype; v_option text; v_essay_text text; v_rubric text; v_count int;
begin
  select * into v_attempt from public.doctrine_attempts where id=p_attempt_id;
  if v_attempt.id is null or not app_private.actor_can_review_doctrine(p_actor_user_id,v_attempt.region_id) then raise exception 'Not authorized to grade this doctrine attempt'; end if;
  if v_attempt.status not in ('awaiting_grading','grading_in_progress') then raise exception 'This doctrine attempt is not open for essay grading'; end if;
  if p_score not between 1 and 7 then raise exception 'Essay scores must be between 1 and 7'; end if;
  if not exists(select 1 from public.doctrine_questions q where q.id=p_question_id and q.assessment_version_id=v_attempt.assessment_version_id and q.question_type='essay') then raise exception 'This question is not an essay in this doctrine assessment'; end if;
  select r.essay_option_key,r.essay_text into v_option,v_essay_text from public.doctrine_responses r where r.attempt_id=p_attempt_id and r.question_id=p_question_id;
  if nullif(trim(coalesce(v_essay_text,'')),'') is null then
    if p_score<>1 then raise exception 'An unanswered essay must receive a score of 1'; end if;
    v_rubric := 'No essay response was submitted before the assessment closed. Under the 1–7 doctrine essay rubric, a non-answer receives a score of 1.';
  else
    if v_option is null then raise exception 'The applicant response is missing its essay option'; end if;
    select rubric_text into v_rubric from public.doctrine_essay_rubrics where question_id=p_question_id and option_key=v_option;
    if v_rubric is null then raise exception 'Essay rubric is not configured'; end if;
  end if;
  insert into public.doctrine_essay_reviews(attempt_id,question_id,essay_option_key,grader_user_id,score,grader_note,doctrinal_concern,concern_note,rubric_snapshot,graded_at,updated_at)
  values(p_attempt_id,p_question_id,v_option,p_actor_user_id,p_score,nullif(trim(coalesce(p_grader_note,'')),''),p_doctrinal_concern,nullif(trim(coalesce(p_concern_note,'')),''),v_rubric,now(),now())
  on conflict(attempt_id,question_id) do update set essay_option_key=excluded.essay_option_key,grader_user_id=excluded.grader_user_id,score=excluded.score,grader_note=excluded.grader_note,doctrinal_concern=excluded.doctrinal_concern,concern_note=excluded.concern_note,rubric_snapshot=excluded.rubric_snapshot,graded_at=now(),updated_at=now();
  update public.doctrine_attempts set status='grading_in_progress',updated_at=now() where id=p_attempt_id and status='awaiting_grading';
  select count(*) into v_count from public.doctrine_essay_reviews where attempt_id=p_attempt_id;
  insert into public.audit_events(person_id,application_id,actor_user_id,action,details) values(v_attempt.person_id,v_attempt.application_id,p_actor_user_id,'doctrine_essay_review_saved',jsonb_build_object('attempt_id',p_attempt_id,'question_id',p_question_id,'score',p_score,'doctrinal_concern',p_doctrinal_concern,'no_response',nullif(trim(coalesce(v_essay_text,'')),'') is null));
  return jsonb_build_object('saved',true,'gradedCount',v_count);
end;
$$;
revoke execute on function public.server_save_doctrine_essay_review(uuid,uuid,uuid,int,text,boolean,text) from public,anon,authenticated;
grant execute on function public.server_save_doctrine_essay_review(uuid,uuid,uuid,int,text,boolean,text) to service_role;
