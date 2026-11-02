-- 0086: Only active, global National Office accounts can view or review
-- SIT applications. Regional staff cannot fetch these details by guessing an
-- application ID, through the staff queue or through the older RED action RPC.
create or replace function app_private.national_private_forms_access()
returns boolean language sql stable security definer set search_path='' as $$
 select (select auth.uid()) is not null and exists (
  select 1 from public.user_accounts ua
  join public.role_assignments ra on ra.user_id=ua.id
  where ua.id=(select auth.uid()) and ua.status='active'
    and ra.role_key in ('national_administrator','national_credentialing_committee_admin')
    and ra.region_id is null and ra.district_id is null
    and ra.starts_at<=current_date and (ra.ends_at is null or ra.ends_at>=current_date)
 );
$$;
revoke all on function app_private.national_private_forms_access() from public,anon,authenticated;

CREATE OR REPLACE FUNCTION app_private.current_staff_sit_waiver(p_application_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_case app_private.sit_waiver_cases%rowtype;
  v_app public.credential_applications%rowtype;
  v_person public.people%rowtype;
begin
  if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
  if not app_private.national_private_forms_access() then raise exception 'National Office access required'; end if;
  select * into v_app from public.credential_applications where id=p_application_id;
  if v_app.id is null then raise exception 'Applicant not found'; end if;
  select * into v_person from public.people where id=v_app.person_id;
  select * into v_case from app_private.sit_waiver_cases where application_id=p_application_id;

  if v_case.id is null then
    return jsonb_build_object('applicationId',p_application_id,'status','not_started','qualifies',false,'screening','{}'::jsonb,'answers','{}'::jsonb,'applicantName',coalesce(nullif(v_person.preferred_name,''),nullif(v_person.legal_name,''),'Applicant'));
  end if;

  return jsonb_build_object(
    'applicationId',v_case.application_id,'caseId',v_case.id,'status',v_case.status,
    'qualifies',app_private.sit_screening_qualifies(v_case.screening),
    'screening',v_case.screening,'answers',v_case.answers,'submittedAt',v_case.submitted_at,
    'redDecision',v_case.red_decision,'redDecidedAt',v_case.red_decided_at,'redNote',v_case.red_note,
    'nationalDecision',v_case.national_decision,'nationalDecidedAt',v_case.national_decided_at,'nationalNote',v_case.national_note,
    'applicantName',coalesce(nullif(v_person.preferred_name,''),nullif(v_person.legal_name,''),'Applicant'),
    'email',v_person.email
  );
end;
$function$;


CREATE OR REPLACE FUNCTION app_private.current_staff_applicant_queue()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_result jsonb;
begin
  if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
  if not exists(
    select 1 from public.user_accounts ua
    where ua.id=(select auth.uid()) and ua.status='active'
  ) then
    raise exception 'Active staff account required';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'applicationId',a.id,
    'displayId',a.display_id,
    'applicantName',coalesce(nullif(p.preferred_name,''),nullif(p.legal_name,''),'Applicant'),
    'email',coalesce(p.email,''),
    'workflowState',a.workflow_state,
    'credentialTypeCode',ct.code,
    'credentialTypeName',ct.name,
    'regionId',coalesce(a.region_id,a.suggested_region_id),
    'regionCode',r.code,
    'regionName',r.name,
    'districtId',coalesce(a.district_id,a.suggested_district_id),
    'districtCode',d.code,
    'districtName',d.name,
    'pathwayVersionId',a.pathway_version_id,
    'pathwayVersionLabel',pv.version_label,
    'submittedAt',a.submitted_getting_acquainted_at,
    'updatedAt',a.updated_at,
    'needsDistrict',(coalesce(a.district_id,a.suggested_district_id) is null),
    'hasOpenException',exists(
      select 1 from public.exception_cases ec
      where ec.application_id=a.id
        and ec.status not in ('resolved','cleared','cancelled')
    ),
    'referencesStatus',(select rs.status from public.reference_sets rs where rs.application_id=a.id limit 1),
    'doctrineStatus',(select da.status from public.doctrine_attempts da where da.application_id=a.id order by da.attempt_number desc limit 1),
    'backgroundStatus',(select bc.status from app_private.background_check_cases bc where bc.application_id=a.id and bc.is_current order by bc.case_number desc limit 1),
    'sitWaiverStatus',case when app_private.national_private_forms_access()
       then (select sw.status from app_private.sit_waiver_cases sw where sw.application_id=a.id limit 1)
       else null end,
    'packetStatus',(select cp.status from app_private.credential_packets cp where cp.application_id=a.id and cp.packet_type='interview' order by cp.version desc limit 1),
    'committeeStatus',(select ic.status from app_private.interview_committees ic where ic.application_id=a.id and ic.status<>'cancelled' order by ic.created_at desc limit 1),
    'interviewStatus',(select s.status from app_private.interview_sessions s where s.application_id=a.id order by s.created_at desc limit 1),
    'drOpenCount',(select count(*) from public.divorce_remarriage_cases dr where dr.application_id=a.id and dr.status not in ('resolved_approved','cancelled')),
    'noteCount',(
      (select count(*) from app_private.applicant_staff_notes n where n.application_id=a.id)
      +(select count(*) from public.audit_events ae where ae.application_id=a.id and ae.details ? 'note' and nullif(trim(ae.details->>'note'),'') is not null)
    )
  ) order by a.updated_at desc,a.created_at desc),'[]'::jsonb) into v_result
  from public.credential_applications a
  join public.people p on p.id=a.person_id
  left join public.credential_types ct on ct.id=a.credential_type_id
  left join public.regions r on r.id=coalesce(a.region_id,a.suggested_region_id)
  left join public.districts d on d.id=coalesce(a.district_id,a.suggested_district_id)
  left join public.pathway_versions pv on pv.id=a.pathway_version_id
  where app_private.current_staff_can_view_application(a.id);

  return v_result;
end;
$function$;


create or replace function app_private.staff_sit_waiver_action(
 p_application_id uuid,p_action text,p_note text default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_actor uuid:=(select auth.uid());v_case app_private.sit_waiver_cases%rowtype;
begin
 if not app_private.national_private_forms_access() then
  raise exception 'National Office access required'; end if;
 if p_action not in ('national_approve','national_not_approve') then
  raise exception 'Only National Office decisions are allowed'; end if;
 select * into v_case from app_private.sit_waiver_cases
 where application_id=p_application_id for update;
 if v_case.id is null then raise exception 'SIT Waiver record not found'; end if;
 if v_case.status not in ('submitted','national_pending','red_not_approved')
 then raise exception 'Waiver must be submitted for National review first'; end if;
 if p_action='national_not_approve' and nullif(trim(coalesce(p_note,'')),'') is null
 then raise exception 'Explain the National decision before saving'; end if;
 update app_private.sit_waiver_cases set
  status=case when p_action='national_approve' then 'national_approved' else 'national_not_approved' end,
  national_decision=case when p_action='national_approve' then 'approved' else 'not_approved' end,
  national_decided_by=v_actor,
  national_decided_at=now(),
  national_note=nullif(trim(coalesce(p_note,'')),''),
  updated_at=now()
 where id=v_case.id;
 insert into public.audit_events(person_id,application_id,actor_user_id,action,details)
 values(v_case.person_id,v_case.application_id,v_actor,'sit_waiver_national_decision',
 jsonb_build_object('caseId',v_case.id,'outcome',p_action));
 return app_private.current_staff_sit_waiver(p_application_id);
end;
$$;
revoke all on function app_private.current_staff_sit_waiver(uuid) from public,anon,authenticated;
grant execute on function app_private.current_staff_sit_waiver(uuid) to authenticated;
revoke all on function app_private.staff_sit_waiver_action(uuid,text,text) from public,anon,authenticated;
grant execute on function app_private.staff_sit_waiver_action(uuid,text,text) to authenticated;
