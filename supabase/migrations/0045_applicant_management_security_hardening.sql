-- Keep the enriched applicant queue behind the private schema so the exposed RPC
-- is an invoker wrapper rather than a public SECURITY DEFINER function.

create or replace function app_private.current_staff_applicant_queue()
returns jsonb
language plpgsql
stable
security definer
set search_path=''
as $$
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
    'submittedAt',a.submitted_getting_acquainted_at,
    'updatedAt',a.updated_at,
    'needsDistrict',(coalesce(a.district_id,a.suggested_district_id) is null),
    'hasOpenException',exists(
      select 1 from public.exception_cases ec
      where ec.application_id=a.id
        and ec.status not in ('resolved','cleared','cancelled')
    ),
    'referencesStatus',(
      select rs.status
      from public.reference_sets rs
      where rs.application_id=a.id
      limit 1
    ),
    'doctrineStatus',(
      select da.status
      from public.doctrine_attempts da
      where da.application_id=a.id
      order by da.attempt_number desc
      limit 1
    ),
    'backgroundStatus',(
      select bc.status
      from app_private.background_check_cases bc
      where bc.application_id=a.id and bc.is_current
      order by bc.case_number desc
      limit 1
    ),
    'sitWaiverStatus',(
      select sw.status
      from app_private.sit_waiver_cases sw
      where sw.application_id=a.id
      limit 1
    ),
    'packetStatus',(
      select cp.status
      from app_private.credential_packets cp
      where cp.application_id=a.id and cp.packet_type='interview'
      order by cp.version desc
      limit 1
    ),
    'committeeStatus',(
      select ic.status
      from app_private.interview_committees ic
      where ic.application_id=a.id and ic.status<>'cancelled'
      order by ic.created_at desc
      limit 1
    ),
    'interviewStatus',(
      select s.status
      from app_private.interview_sessions s
      where s.application_id=a.id
      order by s.created_at desc
      limit 1
    ),
    'drOpenCount',(
      select count(*)
      from public.divorce_remarriage_cases dr
      where dr.application_id=a.id
        and dr.status not in ('resolved_approved','cancelled')
    ),
    'noteCount',(
      (select count(*) from app_private.applicant_staff_notes n where n.application_id=a.id)
      +
      (select count(*)
       from public.audit_events ae
       where ae.application_id=a.id
         and ae.details ? 'note'
         and nullif(trim(ae.details->>'note'),'') is not null)
    )
  ) order by a.updated_at desc,a.created_at desc),'[]'::jsonb) into v_result
  from public.credential_applications a
  join public.people p on p.id=a.person_id
  left join public.credential_types ct on ct.id=a.credential_type_id
  left join public.regions r on r.id=coalesce(a.region_id,a.suggested_region_id)
  left join public.districts d on d.id=coalesce(a.district_id,a.suggested_district_id)
  where app_private.current_staff_can_view_application(a.id);

  return v_result;
end;
$$;

revoke all on function app_private.current_staff_applicant_queue() from public,anon;
grant execute on function app_private.current_staff_applicant_queue() to authenticated,service_role;

create or replace function public.current_staff_applicant_queue()
returns jsonb
language sql
stable
security invoker
set search_path=''
as $$ select app_private.current_staff_applicant_queue(); $$;

revoke all on function public.current_staff_applicant_queue() from public,anon;
grant execute on function public.current_staff_applicant_queue() to authenticated;
