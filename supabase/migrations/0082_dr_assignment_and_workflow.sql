
-- Full live D&R case workflow. Existing questionnaire submissions and case
-- records remain intact; all decisions are audited and separately recorded.

create table if not exists app_private.dr_notification_outbox (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references public.divorce_remarriage_cases(id) on delete cascade,
  recipient_user_id uuid not null references public.user_accounts(id),
  reason text not null check (reason in ('initial','reassigned','reminder','red_review','clarification')),
  status text not null default 'queued' check (status in ('queued','processing','sent','failed','cancelled')),
  attempts integer not null default 0,
  available_after timestamptz not null default now(),
  claimed_at timestamptz,
  sent_at timestamptz,
  provider_message_id text,
  error_summary text,
  created_at timestamptz not null default now()
);
create index if not exists dr_notification_outbox_pending_idx
  on app_private.dr_notification_outbox(status,available_after,created_at);
create unique index if not exists dr_notification_one_initial_per_case
  on app_private.dr_notification_outbox(case_id) where reason='initial';
alter table app_private.dr_notification_outbox enable row level security;
revoke all on app_private.dr_notification_outbox from public,anon,authenticated;
grant all on app_private.dr_notification_outbox to service_role;

create or replace function app_private.ensure_divorce_remarriage_case(
 p_application_id uuid,p_subject_type text,p_subject_name text,
 p_trigger_source text,p_exception_case_id uuid default null
) returns uuid language plpgsql security definer set search_path='' as $$
declare v_id uuid; v_person uuid; v_region uuid; v_red uuid; v_new boolean:=false; v_case public.divorce_remarriage_cases%rowtype;
begin
 if p_subject_type not in ('applicant','spouse') then raise exception 'Invalid D&R subject'; end if;
 select person_id,coalesce(region_id,suggested_region_id) into v_person,v_region
 from public.credential_applications where id=p_application_id;
 if v_person is null then raise exception 'Credential application not found'; end if;
 select ra.user_id into v_red from public.role_assignments ra
 join public.user_accounts ua on ua.id=ra.user_id and ua.status='active'
 where ra.role_key='red' and ra.region_id is not distinct from v_region
   and ra.starts_at<=current_date and (ra.ends_at is null or ra.ends_at>=current_date)
 order by ra.created_at limit 1;
 select * into v_case from public.divorce_remarriage_cases
 where application_id=p_application_id and subject_type=p_subject_type for update;
 if v_case.id is null then
   insert into public.divorce_remarriage_cases
    (application_id,person_id,exception_case_id,subject_type,subject_name,
     region_id,status,owner_red_user_id,assigned_interviewer_user_id,trigger_source)
   values(p_application_id,v_person,p_exception_case_id,p_subject_type,
     nullif(trim(coalesce(p_subject_name,'')),''),v_region,
     case when v_red is null then 'awaiting_assignment' else 'interview_assigned' end,
     v_red,v_red,p_trigger_source) returning id into v_id;
   v_new:=true;
 else
   v_id:=v_case.id;
   update public.divorce_remarriage_cases set
    exception_case_id=coalesce(exception_case_id,p_exception_case_id),
    subject_name=coalesce(nullif(trim(coalesce(p_subject_name,'')),''),subject_name),
    region_id=coalesce(region_id,v_region),
    owner_red_user_id=coalesce(owner_red_user_id,v_red),
    assigned_interviewer_user_id=case
      when assigned_interviewer_user_id is null and status='awaiting_assignment'
      then coalesce(owner_red_user_id,v_red) else assigned_interviewer_user_id end,
    status=case when status='awaiting_assignment'
       and coalesce(assigned_interviewer_user_id,owner_red_user_id,v_red) is not null
       then 'interview_assigned' else status end,
    updated_at=now()
   where id=v_id;
 end if;
 if v_new then
   insert into public.audit_events(person_id,application_id,action,details)
   values(v_person,p_application_id,'divorce_remarriage_case_created',
     jsonb_build_object('case_id',v_id,'subject_type',p_subject_type,'trigger_source',p_trigger_source));
 end if;
 insert into app_private.dr_notification_outbox(case_id,recipient_user_id,reason)
 select c.id,c.assigned_interviewer_user_id,'initial'
 from public.divorce_remarriage_cases c
 where c.id=v_id and c.assigned_interviewer_user_id is not null and
   c.status in ('interview_assigned','awaiting_assignment')
 on conflict do nothing;
 return v_id;
end;
$$;
revoke all on function app_private.ensure_divorce_remarriage_case(uuid,text,text,text,uuid) from public,anon,authenticated;

-- Existing two-case files (and other earlier cases) receive a RED interviewer
-- automatically without overwriting any manual assignment.
with chosen as (
 select c.id,
  (select ra.user_id from public.role_assignments ra join public.user_accounts ua
     on ua.id=ra.user_id and ua.status='active'
   where ra.role_key='red' and ra.region_id is not distinct from c.region_id
      and ra.starts_at<=current_date and (ra.ends_at is null or ra.ends_at>=current_date)
   order by ra.created_at limit 1) as red_id
 from public.divorce_remarriage_cases c
 where c.status='awaiting_assignment' and c.assigned_interviewer_user_id is null
)
update public.divorce_remarriage_cases c set
 owner_red_user_id=coalesce(c.owner_red_user_id,chosen.red_id),
 assigned_interviewer_user_id=coalesce(c.owner_red_user_id,chosen.red_id),
 status=case when coalesce(c.owner_red_user_id,chosen.red_id) is not null
             then 'interview_assigned' else c.status end,
 updated_at=now()
from chosen where c.id=chosen.id and coalesce(c.owner_red_user_id,chosen.red_id) is not null;
insert into app_private.dr_notification_outbox(case_id,recipient_user_id,reason)
select c.id,c.assigned_interviewer_user_id,'initial'
from public.divorce_remarriage_cases c
where c.status='interview_assigned' and c.assigned_interviewer_user_id is not null
on conflict do nothing;

-- All applicant-specific data is returned through one narrow authenticated RPC,
-- including a standalone assigned-interviewer view for authorized staff.
create or replace function app_private.staff_dr_context(p_application_id uuid,p_case_id uuid default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_actor uuid:=(select auth.uid()); v_application uuid; v_region uuid;
  v_admin boolean; v_red boolean; v_result jsonb;
begin
 if v_actor is null or not exists(select 1 from public.user_accounts where id=v_actor and status='active')
 then raise exception 'Active account required'; end if;
 if p_case_id is not null then
   select c.application_id into v_application from public.divorce_remarriage_cases c where c.id=p_case_id;
 else v_application:=p_application_id; end if;
 if v_application is null or (p_application_id is not null and v_application<>p_application_id)
 then raise exception 'D&R case not found'; end if;
 select coalesce(region_id,suggested_region_id) into v_region
 from public.credential_applications where id=v_application;
 v_admin := app_private.current_staff_can_view_application(v_application)
     and (app_private.user_is_national_admin()
        or app_private.user_has_role('credentialing_manager',v_region)
        or app_private.user_has_role('regional_administrator',v_region)
        or app_private.user_has_role('red',v_region));
 v_red := app_private.user_is_national_admin() or app_private.user_has_role('red',v_region);
 if not v_admin and (p_case_id is null or not exists(
    select 1 from public.divorce_remarriage_cases c
    where c.id=p_case_id and c.application_id=v_application and c.assigned_interviewer_user_id=v_actor))
 then raise exception 'Not authorized for this confidential review'; end if;

 select jsonb_build_object(
 'applicationId',v_application,'actorId',v_actor,'canManage',v_admin,'canRed',v_red,
 'canBoard',(app_private.user_is_national_admin() or app_private.user_has_role('red',v_region)
    or app_private.user_has_role('credentialing_manager',v_region)),
 'assignees',case when v_admin then (
  select coalesce(jsonb_agg(jsonb_build_object('id',u.id,'name',coalesce(nullif(u.display_name,''),u.email),'email',u.email)
    order by coalesce(nullif(u.display_name,''),u.email)),'[]'::jsonb)
  from public.user_accounts u where u.status='active'
  and exists(select 1 from public.role_assignments ra where ra.user_id=u.id
    and ra.starts_at<=current_date and (ra.ends_at is null or ra.ends_at>=current_date)
    and (ra.role_key='national_administrator' or (
      ra.region_id is not distinct from v_region
      and ra.role_key in ('red','credentialing_manager','regional_administrator',
        'district_director','interview_coordinator','doctrinal_reviewer','advocate'))))
 ) else '[]'::jsonb end,
 'cases',coalesce((
    select jsonb_agg(jsonb_build_object(
      'id',c.id,'applicationId',c.application_id,'subjectType',c.subject_type,
      'subjectName',coalesce(nullif(c.subject_name,''),case when c.subject_type='spouse' then 'Spouse' else 'Applicant' end),
      'status',c.status,'triggerSource',c.trigger_source,
      'ownerRedId',c.owner_red_user_id,'ownerRedName',coalesce(nullif(owner.display_name,''),owner.email,'Not assigned'),
      'assignedId',c.assigned_interviewer_user_id,'assignedName',coalesce(nullif(assigned.display_name,''),assigned.email,'Not assigned'),
      'interviewPayload',c.interview_payload,'interviewCompletedAt',c.interview_completed_at,
      'updatedAt',c.updated_at,'canInterview',(v_admin or c.assigned_interviewer_user_id=v_actor),
      'canRedReview',v_red,
      'marriages',coalesce((
        select jsonb_agg(jsonb_build_object(
          'formerSpouseName',m.former_spouse_name,'marriedAt',m.married_at,
          'endedAt',m.ended_at,'endedBy',m.ended_by,'counselingSought',m.counseling_sought,
          'circumstances',m.circumstances,'basisCode',m.basis_code,
          'basisExplanation',m.basis_explanation) order by m.sequence_number)
        from public.divorce_remarriage_marriages m where m.case_id=c.id),'[]'::jsonb),
      'reviews',coalesce((select jsonb_agg(jsonb_build_object(
        'recommendation',r.recommendation,'notes',r.notes,'determination',r.determination_label_snapshot,
        'at',r.reviewed_at) order by r.reviewed_at desc)
        from public.divorce_remarriage_reviews r where r.case_id=c.id),'[]'::jsonb),
      'boardActions',coalesce((select jsonb_agg(jsonb_build_object(
        'result',b.result,'meetingDate',bm.meeting_date,'yesVotes',b.yes_votes,
        'noVotes',b.no_votes,'eligibleVoters',b.eligible_voters,'notes',b.notes,'at',b.recorded_at)
        order by b.recorded_at desc)
        from public.board_actions b join public.board_meetings bm on bm.id=b.board_meeting_id
        where b.related_case_id=c.id and b.action_type='divorce_remarriage'),'[]'::jsonb)
     ) order by c.subject_type)
    from public.divorce_remarriage_cases c
    left join public.user_accounts owner on owner.id=c.owner_red_user_id
    left join public.user_accounts assigned on assigned.id=c.assigned_interviewer_user_id
    where c.application_id=v_application and (p_case_id is null or c.id=p_case_id)
      and (v_admin or c.assigned_interviewer_user_id=v_actor)
 ),'[]'::jsonb)
 ) into v_result;
 return v_result;
end;
$$;
revoke all on function app_private.staff_dr_context(uuid,uuid) from public,anon;
grant execute on function app_private.staff_dr_context(uuid,uuid) to authenticated;
create or replace function public.staff_dr_context(p_application_id uuid,p_case_id uuid default null)
returns jsonb language sql stable security invoker set search_path='' as $$
 select app_private.staff_dr_context(p_application_id,p_case_id);
$$;
revoke all on function public.staff_dr_context(uuid,uuid) from public,anon;
grant execute on function public.staff_dr_context(uuid,uuid) to authenticated;

create or replace function app_private.staff_dr_assign(p_case_id uuid,p_assignee_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_case public.divorce_remarriage_cases%rowtype; v_actor uuid:=(select auth.uid());
begin
 select * into v_case from public.divorce_remarriage_cases where id=p_case_id for update;
 if v_case.id is null or v_actor is null or not
    (app_private.user_is_national_admin()
      or app_private.user_has_role('credentialing_manager',v_case.region_id)
      or app_private.user_has_role('regional_administrator',v_case.region_id)
      or app_private.user_has_role('red',v_case.region_id))
 then raise exception 'Not authorized to assign this case'; end if;
 if v_case.status in ('board_ready','board_scheduled','resolved_approved','resolved_not_approved','cancelled')
 then raise exception 'Case cannot be reassigned at this stage'; end if;
 if not exists(select 1 from public.user_accounts u where u.id=p_assignee_id and u.status='active'
   and exists(select 1 from public.role_assignments ra where ra.user_id=u.id
     and ra.starts_at<=current_date and (ra.ends_at is null or ra.ends_at>=current_date)
     and (ra.role_key='national_administrator' or (ra.region_id is not distinct from v_case.region_id
       and ra.role_key in ('red','credentialing_manager','regional_administrator',
         'district_director','interview_coordinator','doctrinal_reviewer','advocate')))))
 then raise exception 'Choose an active staff account in this region'; end if;
 if v_case.assigned_interviewer_user_id is not distinct from p_assignee_id
 then return jsonb_build_object('assigned',true,'unchanged',true); end if;
 update public.divorce_remarriage_cases set assigned_interviewer_user_id=p_assignee_id,
   assigned_by_user_id=v_actor,status=case when status='awaiting_assignment' then 'interview_assigned' else status end,
   updated_at=now() where id=p_case_id;
 update app_private.dr_notification_outbox set status='cancelled'
 where case_id=p_case_id and status='queued' and recipient_user_id<>p_assignee_id
   and reason in ('initial','reassigned','clarification');
 insert into app_private.dr_notification_outbox(case_id,recipient_user_id,reason)
 values(p_case_id,p_assignee_id,'reassigned');
 insert into public.audit_events(person_id,application_id,actor_user_id,action,details)
 values(v_case.person_id,v_case.application_id,v_actor,'dr_interviewer_assigned',
   jsonb_build_object('case_id',p_case_id,'assignee_id',p_assignee_id));
 return jsonb_build_object('assigned',true);
end;
$$;
revoke all on function app_private.staff_dr_assign(uuid,uuid) from public,anon;
grant execute on function app_private.staff_dr_assign(uuid,uuid) to authenticated;
create or replace function public.staff_dr_assign(p_case_id uuid,p_assignee_id uuid)
returns jsonb language sql security invoker set search_path='' as $$
 select app_private.staff_dr_assign(p_case_id,p_assignee_id);
$$;
revoke all on function public.staff_dr_assign(uuid,uuid) from public,anon;
grant execute on function public.staff_dr_assign(uuid,uuid) to authenticated;

create or replace function app_private.staff_dr_queue_reminder(p_case_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_case public.divorce_remarriage_cases%rowtype; v_id uuid; v_actor uuid:=(select auth.uid());
begin
 select * into v_case from public.divorce_remarriage_cases where id=p_case_id;
 if v_case.id is null or v_actor is null or not (
   app_private.user_is_national_admin()
   or app_private.user_has_role('credentialing_manager',v_case.region_id)
   or app_private.user_has_role('regional_administrator',v_case.region_id)
   or app_private.user_has_role('red',v_case.region_id))
 then raise exception 'Not authorized to resend this review'; end if;
 if v_case.owner_red_user_id is null then raise exception 'No RED is assigned to this region'; end if;
 if v_case.status in ('resolved_approved','resolved_not_approved','cancelled')
 then raise exception 'This review is already closed'; end if;
 insert into app_private.dr_notification_outbox(case_id,recipient_user_id,reason)
 values(v_case.id,v_case.owner_red_user_id,'reminder') returning id into v_id;
 insert into public.audit_events(person_id,application_id,actor_user_id,action,details)
 values(v_case.person_id,v_case.application_id,v_actor,'dr_red_notification_queued',
   jsonb_build_object('case_id',v_case.id,'notification_id',v_id));
 return jsonb_build_object('notificationId',v_id);
end;
$$;
revoke all on function app_private.staff_dr_queue_reminder(uuid) from public,anon;
grant execute on function app_private.staff_dr_queue_reminder(uuid) to authenticated;
create or replace function public.staff_dr_queue_reminder(p_case_id uuid)
returns jsonb language sql security invoker set search_path='' as $$
 select app_private.staff_dr_queue_reminder(p_case_id);
$$;
revoke all on function public.staff_dr_queue_reminder(uuid) from public,anon;
grant execute on function public.staff_dr_queue_reminder(uuid) to authenticated;

create or replace function app_private.staff_dr_save_interview(p_case_id uuid,p_payload jsonb,p_marriages jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_case public.divorce_remarriage_cases%rowtype; v_actor uuid:=(select auth.uid()); v_manager boolean;
begin
 select * into v_case from public.divorce_remarriage_cases where id=p_case_id for update;
 if v_case.id is null or v_actor is null then raise exception 'Case unavailable'; end if;
 v_manager:=app_private.user_is_national_admin()
   or app_private.user_has_role('credentialing_manager',v_case.region_id)
   or app_private.user_has_role('regional_administrator',v_case.region_id)
   or app_private.user_has_role('red',v_case.region_id);
 if not (v_manager or v_case.assigned_interviewer_user_id=v_actor) then
   raise exception 'Not authorized to edit this interview'; end if;
 if v_case.status not in ('awaiting_assignment','interview_assigned','interview_in_progress','clarification_requested')
 then raise exception 'Interview is no longer editable'; end if;
 if jsonb_typeof(p_payload)<>'object' or jsonb_typeof(p_marriages)<>'array'
   or jsonb_array_length(p_marriages)>6
   or octet_length(p_payload::text)>60000 or octet_length(p_marriages::text)>100000
 then raise exception 'Invalid interview draft'; end if;
 update public.divorce_remarriage_cases set
   interview_payload=(p_payload-'marriages')||jsonb_build_object('marriages',p_marriages),
   status='interview_in_progress',interview_started_at=coalesce(interview_started_at,now()),
   updated_at=now() where id=p_case_id;
 return jsonb_build_object('saved',true);
end;
$$;
revoke all on function app_private.staff_dr_save_interview(uuid,jsonb,jsonb) from public,anon;
grant execute on function app_private.staff_dr_save_interview(uuid,jsonb,jsonb) to authenticated;
create or replace function public.staff_dr_save_interview(p_case_id uuid,p_payload jsonb,p_marriages jsonb)
returns jsonb language sql security invoker set search_path='' as $$
 select app_private.staff_dr_save_interview(p_case_id,p_payload,p_marriages);
$$;
revoke all on function public.staff_dr_save_interview(uuid,jsonb,jsonb) from public,anon;
grant execute on function public.staff_dr_save_interview(uuid,jsonb,jsonb) to authenticated;

create or replace function app_private.staff_dr_complete_interview(p_case_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_case public.divorce_remarriage_cases%rowtype; v_actor uuid:=(select auth.uid());
  v_manager boolean; v_marriages jsonb; v_row jsonb; v_index int:=0;
begin
 select * into v_case from public.divorce_remarriage_cases where id=p_case_id for update;
 if v_case.id is null or v_actor is null then raise exception 'Case unavailable'; end if;
 v_manager:=app_private.user_is_national_admin()
   or app_private.user_has_role('credentialing_manager',v_case.region_id)
   or app_private.user_has_role('regional_administrator',v_case.region_id)
   or app_private.user_has_role('red',v_case.region_id);
 if not (v_manager or v_case.assigned_interviewer_user_id=v_actor) then
   raise exception 'Not authorized to complete this interview'; end if;
 if v_case.status not in ('interview_in_progress','interview_assigned','clarification_requested')
 then raise exception 'Interview cannot be completed at this stage'; end if;
 v_marriages:=coalesce(v_case.interview_payload->'marriages','[]'::jsonb);
 if jsonb_typeof(v_marriages)<>'array' or jsonb_array_length(v_marriages)=0
 then raise exception 'Add the circumstances for at least one prior marriage'; end if;
 if nullif(trim(coalesce(v_case.interview_payload->>'interviewDate','')),'') is null
    or nullif(trim(coalesce(v_case.interview_payload->>'interviewees','')),'') is null
    or nullif(trim(coalesce(v_case.interview_payload->>'summary','')),'') is null
 then raise exception 'Interview date, participants and summary are required'; end if;
 for v_row in select value from jsonb_array_elements(v_marriages) loop
   v_index:=v_index+1;
   if nullif(trim(coalesce(v_row->>'formerSpouseName','')),'') is null
      or nullif(trim(coalesce(v_row->>'endedBy','')),'') is null
      or nullif(trim(coalesce(v_row->>'circumstances','')),'') is null
      or nullif(trim(coalesce(v_row->>'basisExplanation','')),'') is null
   then raise exception 'Complete former spouse, how marriage ended, circumstances, and scriptural explanation for marriage %',v_index; end if;
   insert into public.divorce_remarriage_marriages
    (case_id,sequence_number,former_spouse_name,married_at,ended_at,ended_by,
      counseling_sought,circumstances,basis_code,basis_label_snapshot,basis_explanation)
   values(p_case_id,v_index,v_row->>'formerSpouseName',
    nullif(v_row->>'marriedAt','')::date,nullif(v_row->>'endedAt','')::date,
    v_row->>'endedBy',v_row->>'counselingSought',v_row->>'circumstances',
    nullif(v_row->>'basisCode',''),nullif(v_row->>'basisCode',''),
    v_row->>'basisExplanation')
   on conflict(case_id,sequence_number) do update set
    former_spouse_name=excluded.former_spouse_name,married_at=excluded.married_at,
    ended_at=excluded.ended_at,ended_by=excluded.ended_by,
    counseling_sought=excluded.counseling_sought,circumstances=excluded.circumstances,
    basis_code=excluded.basis_code,basis_label_snapshot=excluded.basis_label_snapshot,
    basis_explanation=excluded.basis_explanation,updated_at=now();
 end loop;
 update public.divorce_remarriage_cases set status='awaiting_red_review',
  interview_completed_at=now(),updated_at=now() where id=p_case_id;
 if v_case.owner_red_user_id is not null then
  insert into app_private.dr_notification_outbox(case_id,recipient_user_id,reason)
  values(p_case_id,v_case.owner_red_user_id,'red_review');
 end if;
 insert into public.audit_events(person_id,application_id,actor_user_id,action,details)
 values(v_case.person_id,v_case.application_id,v_actor,'dr_interview_completed',
   jsonb_build_object('case_id',p_case_id,'marriage_count',v_index));
 return jsonb_build_object('completed',true);
end;
$$;
revoke all on function app_private.staff_dr_complete_interview(uuid) from public,anon;
grant execute on function app_private.staff_dr_complete_interview(uuid) to authenticated;
create or replace function public.staff_dr_complete_interview(p_case_id uuid)
returns jsonb language sql security invoker set search_path='' as $$
 select app_private.staff_dr_complete_interview(p_case_id);
$$;
revoke all on function public.staff_dr_complete_interview(uuid) from public,anon;
grant execute on function public.staff_dr_complete_interview(uuid) to authenticated;

create or replace function app_private.staff_dr_red_decision(p_case_id uuid,p_action text,p_recommendation text,p_notes text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_case public.divorce_remarriage_cases%rowtype; v_actor uuid:=(select auth.uid());
begin
 select * into v_case from public.divorce_remarriage_cases where id=p_case_id for update;
 if v_case.id is null or v_actor is null
   or not (app_private.user_is_national_admin()
      or app_private.user_has_role('red',v_case.region_id))
 then raise exception 'RED authorization required'; end if;
 if v_case.status<>'awaiting_red_review' then raise exception 'Interview is not awaiting RED review'; end if;
 if p_action not in ('board_ready','clarification') then raise exception 'Invalid review action'; end if;
 if nullif(trim(coalesce(p_notes,'')),'') is null then raise exception 'Review notes are required'; end if;
 if p_action='board_ready' then
   if nullif(trim(coalesce(p_recommendation,'')),'') is null then
     raise exception 'Record the RED recommendation first'; end if;
   insert into public.divorce_remarriage_reviews(case_id,red_user_id,recommendation,notes)
   values(p_case_id,v_actor,trim(p_recommendation),trim(p_notes));
   update public.divorce_remarriage_cases set status='board_ready',red_reviewed_at=now(),
     board_ready_at=now(),updated_at=now() where id=p_case_id;
 else
   update public.divorce_remarriage_cases
    set status='clarification_requested',
      interview_payload=interview_payload||jsonb_build_object('clarificationRequest',trim(p_notes)),
      updated_at=now() where id=p_case_id;
   if v_case.assigned_interviewer_user_id is not null then
     insert into app_private.dr_notification_outbox(case_id,recipient_user_id,reason)
     values(p_case_id,v_case.assigned_interviewer_user_id,'clarification');
   end if;
 end if;
 insert into public.audit_events(person_id,application_id,actor_user_id,action,details)
 values(v_case.person_id,v_case.application_id,v_actor,'dr_red_decision',
   jsonb_build_object('case_id',p_case_id,'outcome',p_action));
 return jsonb_build_object('status',case when p_action='board_ready' then 'board_ready' else 'clarification_requested' end);
end;
$$;
revoke all on function app_private.staff_dr_red_decision(uuid,text,text,text) from public,anon;
grant execute on function app_private.staff_dr_red_decision(uuid,text,text,text) to authenticated;
create or replace function public.staff_dr_red_decision(p_case_id uuid,p_action text,p_recommendation text,p_notes text)
returns jsonb language sql security invoker set search_path='' as $$
 select app_private.staff_dr_red_decision(p_case_id,p_action,p_recommendation,p_notes);
$$;
revoke all on function public.staff_dr_red_decision(uuid,text,text,text) from public,anon;
grant execute on function public.staff_dr_red_decision(uuid,text,text,text) to authenticated;

create or replace function app_private.staff_dr_board_action(
 p_case_id uuid,p_meeting_date date,p_eligible int,p_present int,
 p_yes int,p_no int,p_abstain int,p_result text,p_notes text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_case public.divorce_remarriage_cases%rowtype; v_actor uuid:=(select auth.uid());
 v_meeting uuid; v_action uuid; v_seq int;
begin
 select * into v_case from public.divorce_remarriage_cases where id=p_case_id for update;
 if v_case.id is null or v_actor is null or not(
   app_private.user_is_national_admin()
   or app_private.user_has_role('red',v_case.region_id)
   or app_private.user_has_role('credentialing_manager',v_case.region_id))
 then raise exception 'Authorized regional credentialing leadership required'; end if;
 if v_case.status not in ('board_ready','board_scheduled') then
   raise exception 'RED review must be completed before Board action'; end if;
 if p_meeting_date is null or p_result not in ('approved','not_approved','tabled')
    or p_eligible is null or p_eligible<1 or p_present is null or p_present<1
    or p_present>p_eligible or least(p_yes,p_no,p_abstain)<0
    or p_yes is null or p_no is null or p_abstain is null
    or p_yes+p_no+p_abstain>p_present
 then raise exception 'Enter valid meeting date, voting counts and Board result'; end if;
 if p_result='approved' and p_yes*3<p_eligible*2 then
   raise exception 'The recorded yes votes do not meet the two-thirds regional board threshold'; end if;
 insert into public.board_meetings(region_id,meeting_date,meeting_type,status,created_by)
 values(v_case.region_id,p_meeting_date,'regional_credentialing','open',v_actor)
 on conflict(region_id,meeting_date,meeting_type) do update set updated_at=now()
 returning id into v_meeting;
 select coalesce(max(sequence_number),0)+1 into v_seq from public.board_actions
 where board_meeting_id=v_meeting and application_id=v_case.application_id;
 insert into public.board_actions
  (board_meeting_id,application_id,action_type,related_case_id,sequence_number,
   eligible_voters,members_present,yes_votes,no_votes,abstentions,result,
   recorded_by,recorded_at,notes,threshold_rule)
 values(v_meeting,v_case.application_id,'divorce_remarriage',p_case_id,v_seq,
   p_eligible,p_present,p_yes,p_no,p_abstain,p_result,v_actor,now(),
   nullif(trim(coalesce(p_notes,'')),''),'two_thirds_of_eligible_regional_members')
 returning id into v_action;
 return jsonb_build_object('actionId',v_action,'result',p_result);
end;
$$;
revoke all on function app_private.staff_dr_board_action(uuid,date,int,int,int,int,int,text,text) from public,anon;
grant execute on function app_private.staff_dr_board_action(uuid,date,int,int,int,int,int,text,text) to authenticated;
create or replace function public.staff_dr_board_action(
 p_case_id uuid,p_meeting_date date,p_eligible int,p_present int,
 p_yes int,p_no int,p_abstain int,p_result text,p_notes text)
returns jsonb language sql security invoker set search_path='' as $$
 select app_private.staff_dr_board_action(p_case_id,p_meeting_date,p_eligible,
   p_present,p_yes,p_no,p_abstain,p_result,p_notes);
$$;
revoke all on function public.staff_dr_board_action(uuid,date,int,int,int,int,int,text,text) from public,anon;
grant execute on function public.staff_dr_board_action(uuid,date,int,int,int,int,int,text,text) to authenticated;

-- Notifications are delivered only by the server with service_role. Claiming is
-- atomic, and Resend idempotency keys use the outbox id to avoid duplicates.
create or replace function public.server_claim_dr_notifications(p_limit int default 10,p_notification_id uuid default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare v_now timestamptz:=now();
begin
 return coalesce((
  with chosen as (
    select o.id from app_private.dr_notification_outbox o
    join public.divorce_remarriage_cases c on c.id=o.case_id
    where (p_notification_id is null or o.id=p_notification_id)
      and ((o.status='queued' and o.available_after<=v_now)
          or (o.status='processing' and o.claimed_at<v_now-interval '20 minutes'))
      and (o.reason in ('reminder','red_review') or c.assigned_interviewer_user_id=o.recipient_user_id)
    order by o.created_at for update of o skip locked
    limit least(greatest(p_limit,1),20)
  ), claimed as (
    update app_private.dr_notification_outbox o set status='processing',
      claimed_at=v_now,attempts=o.attempts+1
    where o.id in (select id from chosen)
    returning o.id,o.case_id,o.recipient_user_id,o.reason
  )
  select jsonb_agg(jsonb_build_object(
    'id',cl.id,'caseId',cl.case_id,'reason',cl.reason,
    'recipientEmail',ua.email,'recipientName',coalesce(nullif(ua.display_name,''),ua.email))
    order by cl.id)
  from claimed cl join public.user_accounts ua on ua.id=cl.recipient_user_id and ua.status='active'
 ),'[]'::jsonb);
end;
$$;
revoke all on function public.server_claim_dr_notifications(int,uuid) from public,anon,authenticated;
grant execute on function public.server_claim_dr_notifications(int,uuid) to service_role;

create or replace function public.server_finish_dr_notification(
 p_notification_id uuid,p_success boolean,p_provider_id text default null,p_error text default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare v_attempts int;
begin
 select attempts into v_attempts from app_private.dr_notification_outbox
 where id=p_notification_id and status='processing' for update;
 if not found then raise exception 'Notification claim unavailable'; end if;
 update app_private.dr_notification_outbox set
  status=case when p_success then 'sent'
       when v_attempts>=3 then 'failed' else 'queued' end,
  sent_at=case when p_success then now() else null end,
  provider_message_id=case when p_success then p_provider_id else null end,
  error_summary=case when p_success then null else left(coalesce(p_error,'Delivery failed'),300) end,
  available_after=case when p_success then available_after else now()+interval '15 minutes'*v_attempts end,
  claimed_at=null
 where id=p_notification_id;
 return jsonb_build_object('recorded',true);
end;
$$;
revoke all on function public.server_finish_dr_notification(uuid,boolean,text,text) from public,anon,authenticated;
grant execute on function public.server_finish_dr_notification(uuid,boolean,text,text) to service_role;
