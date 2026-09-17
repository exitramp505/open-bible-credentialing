-- Regional background check workflow. Sensitive reports remain in credentialing-restricted
-- and are only handled by trusted server code.

create table app_private.region_settings (
  region_id uuid primary key references public.regions(id) on delete cascade,
  display_name text not null default '',
  mailing_address text not null default '',
  phone text not null default '',
  email text not null default '',
  website text not null default '',
  background_provider_name text not null default '',
  background_provider_admin_url text not null default '',
  background_applicant_facing_name text not null default 'Background Check',
  background_applicant_instructions text not null default '',
  background_support_text text not null default '',
  background_request_method text not null default 'provider_portal'
    check (background_request_method in ('provider_portal','email','manual','api')),
  background_invitation_behavior text not null default 'provider_emails_applicant'
    check (background_invitation_behavior in ('provider_emails_applicant','staff_sends_instructions','no_applicant_action')),
  background_enabled boolean not null default false,
  updated_by uuid references public.user_accounts(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into app_private.region_settings(region_id,display_name,mailing_address,phone,email,website)
select id,
  case code
    when 'east' then 'Open Bible Churches — East Region'
    when 'pacific' then 'Open Bible Churches — Pacific Region'
    when 'central' then 'Open Bible Churches — Central Region'
    when 'mountain_plains' then 'Open Bible Churches — Mountain Plains Region'
    when 'southeast' then 'Open Bible Churches — Southeast Region'
    else name
  end,
  case when code='east' then '645 Helke Rd, P.O. Box 518, Vandalia, OH 45377' else '' end,
  case when code='east' then '937-898-2864' else '' end,
  case code
    when 'east' then 'credentials@openbibleeast.org'
    when 'pacific' then 'info@pacificopenbible.com'
    when 'central' then 'info@openbiblecentral.org'
    when 'mountain_plains' then 'info@openbiblemountainplains.org'
    when 'southeast' then 'info@openbiblesoutheast.com'
    else ''
  end,
  case code
    when 'east' then 'https://www.openbibleeast.org'
    when 'pacific' then 'http://pacificopenbible.com'
    when 'central' then 'http://openbiblecentral.org'
    when 'mountain_plains' then 'https://www.obmpr.org'
    when 'southeast' then 'http://openbiblesoutheast.com'
    else ''
  end
from public.regions
on conflict(region_id) do nothing;

create table app_private.background_check_cases (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.credential_applications(id) on delete cascade,
  person_id uuid not null references public.people(id) on delete cascade,
  region_id uuid not null references public.regions(id),
  case_number int not null check (case_number > 0),
  is_current boolean not null default true,
  status text not null default 'not_requested'
    check (status in ('not_requested','requested','applicant_reported_complete','report_received','complete','follow_up_required','cancelled')),
  provider_snapshot jsonb not null default '{}'::jsonb,
  external_reference_id text,
  requested_at timestamptz,
  requested_by uuid references public.user_accounts(id),
  applicant_reported_complete_at timestamptz,
  report_received_at timestamptz,
  report_received_by uuid references public.user_accounts(id),
  completed_at timestamptz,
  completed_by uuid references public.user_accounts(id),
  follow_up_note text,
  cancelled_at timestamptz,
  cancelled_by uuid references public.user_accounts(id),
  cancellation_note text,
  created_by uuid references public.user_accounts(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(application_id,case_number)
);
create unique index background_check_current_case_idx on app_private.background_check_cases(application_id) where is_current;
create index background_check_region_status_idx on app_private.background_check_cases(region_id,status);
create index background_check_person_idx on app_private.background_check_cases(person_id);

create table app_private.background_check_reports (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references app_private.background_check_cases(id) on delete cascade,
  application_id uuid not null references public.credential_applications(id) on delete cascade,
  storage_path text not null unique,
  filename text not null,
  mime_type text not null,
  byte_size bigint,
  is_current boolean not null default true,
  uploaded_by uuid references public.user_accounts(id),
  created_at timestamptz not null default now()
);
create unique index background_check_current_report_idx on app_private.background_check_reports(case_id) where is_current;
create index background_check_report_application_idx on app_private.background_check_reports(application_id);

create table app_private.background_check_events (
  id bigint generated always as identity primary key,
  case_id uuid not null references app_private.background_check_cases(id) on delete cascade,
  application_id uuid not null references public.credential_applications(id) on delete cascade,
  actor_user_id uuid references public.user_accounts(id),
  event_type text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index background_check_events_case_idx on app_private.background_check_events(case_id,created_at desc);
create index background_check_events_application_idx on app_private.background_check_events(application_id,created_at desc);

revoke all on app_private.region_settings, app_private.background_check_cases, app_private.background_check_reports, app_private.background_check_events from public,anon,authenticated;
grant select,insert,update,delete on app_private.region_settings, app_private.background_check_cases, app_private.background_check_reports, app_private.background_check_events to service_role;
grant usage,select on sequence app_private.background_check_events_id_seq to service_role;

create or replace function app_private.background_staff_can_manage_application(p_application_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
  with target as (
    select coalesce(a.region_id,a.suggested_region_id) region_id
    from public.credential_applications a where a.id=p_application_id
  )
  select exists(select 1 from target) and (
    app_private.user_is_national_admin()
    or exists(select 1 from target t where app_private.user_has_role('credentialing_manager',t.region_id))
    or exists(select 1 from target t where app_private.user_has_role('regional_administrator',t.region_id))
    or exists(select 1 from target t where app_private.user_has_role('red',t.region_id))
  );
$$;
revoke execute on function app_private.background_staff_can_manage_application(uuid) from public,anon;
grant execute on function app_private.background_staff_can_manage_application(uuid) to authenticated,service_role;

create or replace function app_private.background_actor_can_manage(p_actor uuid,p_region uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(
    select 1 from public.user_accounts ua where ua.id=p_actor and ua.status='active'
  ) and exists(
    select 1 from public.role_assignments ra
    where ra.user_id=p_actor
      and ra.starts_at<=current_date and (ra.ends_at is null or ra.ends_at>=current_date)
      and (
        (ra.role_key='national_administrator' and ra.region_id is null and ra.district_id is null)
        or (ra.role_key in ('credentialing_manager','regional_administrator','red') and ra.region_id is not distinct from p_region)
      )
  );
$$;
revoke execute on function app_private.background_actor_can_manage(uuid,uuid) from public,anon,authenticated;
grant execute on function app_private.background_actor_can_manage(uuid,uuid) to service_role;

create or replace function public.current_staff_region_settings()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_result jsonb;
begin
  if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'regionId',r.id,'regionCode',r.code,'regionName',r.name,
    'displayName',s.display_name,'address',s.mailing_address,'phone',s.phone,'email',s.email,'website',s.website,
    'backgroundProviderName',s.background_provider_name,'backgroundProviderAdminUrl',s.background_provider_admin_url,
    'backgroundApplicantFacingName',s.background_applicant_facing_name,'backgroundApplicantInstructions',s.background_applicant_instructions,
    'backgroundSupportText',s.background_support_text,'backgroundRequestMethod',s.background_request_method,
    'backgroundInvitationBehavior',s.background_invitation_behavior,'backgroundEnabled',s.background_enabled,'updatedAt',s.updated_at
  ) order by r.name),'[]'::jsonb) into v_result
  from public.regions r join app_private.region_settings s on s.region_id=r.id
  where r.is_active and (
    app_private.user_is_national_admin()
    or app_private.user_has_role('credentialing_manager',r.id)
    or app_private.user_has_role('regional_administrator',r.id)
    or app_private.user_has_role('red',r.id)
  );
  return v_result;
end;
$$;
revoke execute on function public.current_staff_region_settings() from public,anon;
grant execute on function public.current_staff_region_settings() to authenticated;

create or replace function public.save_staff_region_settings(
  p_region_id uuid,p_display_name text,p_address text,p_phone text,p_email text,p_website text,
  p_background_provider_name text,p_background_provider_admin_url text,p_background_applicant_facing_name text,
  p_background_applicant_instructions text,p_background_support_text text,p_background_request_method text,
  p_background_invitation_behavior text,p_background_enabled boolean
) returns jsonb language plpgsql security definer set search_path='' as $$
begin
  if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
  if not (
    app_private.user_is_national_admin()
    or app_private.user_has_role('credentialing_manager',p_region_id)
    or app_private.user_has_role('regional_administrator',p_region_id)
    or app_private.user_has_role('red',p_region_id)
  ) then raise exception 'You cannot update this region'; end if;
  if p_background_enabled and (nullif(trim(coalesce(p_background_provider_name,'')),'') is null or nullif(trim(coalesce(p_background_provider_admin_url,'')),'') is null) then
    raise exception 'Provider name and provider portal URL are required before enabling background checks';
  end if;
  if nullif(trim(coalesce(p_background_provider_admin_url,'')),'') is not null and trim(p_background_provider_admin_url) !~* '^https?://' then
    raise exception 'Provider portal URL must begin with http:// or https://';
  end if;
  insert into app_private.region_settings(
    region_id,display_name,mailing_address,phone,email,website,background_provider_name,background_provider_admin_url,
    background_applicant_facing_name,background_applicant_instructions,background_support_text,background_request_method,
    background_invitation_behavior,background_enabled,updated_by,updated_at
  ) values(
    p_region_id,trim(coalesce(p_display_name,'')),trim(coalesce(p_address,'')),trim(coalesce(p_phone,'')),trim(coalesce(p_email,'')),trim(coalesce(p_website,'')),
    trim(coalesce(p_background_provider_name,'')),trim(coalesce(p_background_provider_admin_url,'')),coalesce(nullif(trim(p_background_applicant_facing_name),''),'Background Check'),
    trim(coalesce(p_background_applicant_instructions,'')),trim(coalesce(p_background_support_text,'')),p_background_request_method,p_background_invitation_behavior,
    coalesce(p_background_enabled,false),(select auth.uid()),now()
  ) on conflict(region_id) do update set
    display_name=excluded.display_name,mailing_address=excluded.mailing_address,phone=excluded.phone,email=excluded.email,website=excluded.website,
    background_provider_name=excluded.background_provider_name,background_provider_admin_url=excluded.background_provider_admin_url,
    background_applicant_facing_name=excluded.background_applicant_facing_name,background_applicant_instructions=excluded.background_applicant_instructions,
    background_support_text=excluded.background_support_text,background_request_method=excluded.background_request_method,
    background_invitation_behavior=excluded.background_invitation_behavior,background_enabled=excluded.background_enabled,
    updated_by=excluded.updated_by,updated_at=now();
  return (select row_to_json(x)::jsonb from (
    select r.id "regionId",r.code "regionCode",r.name "regionName",s.background_enabled "backgroundEnabled",s.updated_at "updatedAt"
    from public.regions r join app_private.region_settings s on s.region_id=r.id where r.id=p_region_id
  ) x);
end;
$$;
revoke execute on function public.save_staff_region_settings(uuid,text,text,text,text,text,text,text,text,text,text,text,text,boolean) from public,anon;
grant execute on function public.save_staff_region_settings(uuid,text,text,text,text,text,text,text,text,text,text,text,text,boolean) to authenticated;

create or replace function public.current_applicant_background_check_context()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_result jsonb;
begin
  if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
  select jsonb_build_object(
    'applicationId',a.id,'status',coalesce(c.status,'not_requested'),
    'providerName',case when c.id is not null then c.provider_snapshot->>'applicantFacingName' else null end,
    'instructions',case when c.id is not null then c.provider_snapshot->>'applicantInstructions' else null end,
    'supportText',case when c.id is not null then c.provider_snapshot->>'supportText' else null end,
    'requestedAt',c.requested_at,'applicantReportedCompleteAt',c.applicant_reported_complete_at,
    'reportReceivedAt',c.report_received_at,'completedAt',c.completed_at,
    'canReportComplete',(c.status='requested')
  ) into v_result
  from public.credential_applications a join public.people p on p.id=a.person_id
  left join app_private.background_check_cases c on c.application_id=a.id and c.is_current
  where p.user_id=(select auth.uid()) and a.workflow_state not in ('withdrawn','declined','archived')
  order by a.created_at desc limit 1;
  return v_result;
end;
$$;
revoke execute on function public.current_applicant_background_check_context() from public,anon;
grant execute on function public.current_applicant_background_check_context() to authenticated;

create or replace function public.applicant_report_background_check_complete()
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_case app_private.background_check_cases%rowtype;
begin
  if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
  select c.* into v_case from app_private.background_check_cases c
  join public.people p on p.id=c.person_id
  where p.user_id=(select auth.uid()) and c.is_current
  order by c.created_at desc limit 1 for update of c;
  if v_case.id is null then raise exception 'No background check has been requested'; end if;
  if v_case.status='requested' then
    update app_private.background_check_cases set status='applicant_reported_complete',applicant_reported_complete_at=now(),updated_at=now() where id=v_case.id;
    insert into app_private.background_check_events(case_id,application_id,actor_user_id,event_type)
    values(v_case.id,v_case.application_id,(select auth.uid()),'applicant_reported_complete');
  elsif v_case.status not in ('applicant_reported_complete','report_received','complete','follow_up_required') then
    raise exception 'This background check cannot be marked complete from its current status';
  end if;
  return public.current_applicant_background_check_context();
end;
$$;
revoke execute on function public.applicant_report_background_check_complete() from public,anon;
grant execute on function public.applicant_report_background_check_complete() to authenticated;

create or replace function public.current_staff_background_check(p_application_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_result jsonb;
begin
  if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
  if not app_private.background_staff_can_manage_application(p_application_id) then raise exception 'Not authorized for this background check'; end if;
  select jsonb_build_object(
    'applicationId',a.id,'applicantName',coalesce(nullif(p.preferred_name,''),nullif(p.legal_name,''),'Applicant'),'email',p.email,
    'regionId',coalesce(a.region_id,a.suggested_region_id),'regionName',r.name,
    'provider',jsonb_build_object(
      'enabled',coalesce(s.background_enabled,false),'providerName',coalesce(s.background_provider_name,''),'adminUrl',coalesce(s.background_provider_admin_url,''),
      'applicantFacingName',coalesce(s.background_applicant_facing_name,'Background Check'),'applicantInstructions',coalesce(s.background_applicant_instructions,''),
      'supportText',coalesce(s.background_support_text,''),'requestMethod',coalesce(s.background_request_method,'provider_portal'),
      'invitationBehavior',coalesce(s.background_invitation_behavior,'provider_emails_applicant')
    ),
    'case',case when c.id is null then null else jsonb_build_object(
      'caseId',c.id,'caseNumber',c.case_number,'status',c.status,'providerSnapshot',c.provider_snapshot,'externalReferenceId',c.external_reference_id,
      'requestedAt',c.requested_at,'applicantReportedCompleteAt',c.applicant_reported_complete_at,'reportReceivedAt',c.report_received_at,
      'completedAt',c.completed_at,'followUpNote',c.follow_up_note,'createdAt',c.created_at
    ) end,
    'report',case when br.id is null then null else jsonb_build_object('reportId',br.id,'filename',br.filename,'mimeType',br.mime_type,'byteSize',br.byte_size,'uploadedAt',br.created_at) end,
    'events',coalesce((select jsonb_agg(jsonb_build_object('type',e.event_type,'at',e.created_at,'details',e.details) order by e.created_at desc) from app_private.background_check_events e where e.case_id=c.id),'[]'::jsonb)
  ) into v_result
  from public.credential_applications a join public.people p on p.id=a.person_id
  left join public.regions r on r.id=coalesce(a.region_id,a.suggested_region_id)
  left join app_private.region_settings s on s.region_id=coalesce(a.region_id,a.suggested_region_id)
  left join app_private.background_check_cases c on c.application_id=a.id and c.is_current
  left join app_private.background_check_reports br on br.case_id=c.id and br.is_current
  where a.id=p_application_id;
  return v_result;
end;
$$;
revoke execute on function public.current_staff_background_check(uuid) from public,anon;
grant execute on function public.current_staff_background_check(uuid) to authenticated;

create or replace function public.current_staff_background_check_queue()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_result jsonb;
begin
  if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'applicationId',a.id,'displayId',a.display_id,'applicantName',coalesce(nullif(p.preferred_name,''),nullif(p.legal_name,''),'Applicant'),'email',p.email,
    'regionName',r.name,'status',coalesce(c.status,'not_requested'),'requestedAt',c.requested_at,
    'applicantReportedCompleteAt',c.applicant_reported_complete_at,'reportReceivedAt',c.report_received_at,'completedAt',c.completed_at
  ) order by case coalesce(c.status,'not_requested') when 'applicant_reported_complete' then 0 when 'report_received' then 1 when 'follow_up_required' then 2 when 'requested' then 3 when 'not_requested' then 4 else 5 end,a.updated_at desc),'[]'::jsonb) into v_result
  from public.credential_applications a join public.people p on p.id=a.person_id
  left join public.regions r on r.id=coalesce(a.region_id,a.suggested_region_id)
  left join app_private.background_check_cases c on c.application_id=a.id and c.is_current
  where a.workflow_state not in ('declined','withdrawn','archived') and p.user_id is not null
    and app_private.background_staff_can_manage_application(a.id);
  return v_result;
end;
$$;
revoke execute on function public.current_staff_background_check_queue() from public,anon;
grant execute on function public.current_staff_background_check_queue() to authenticated;

create or replace function public.staff_background_check_action(p_application_id uuid,p_action text,p_note text default null,p_external_reference_id text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  v_app public.credential_applications%rowtype;
  v_case app_private.background_check_cases%rowtype;
  v_settings app_private.region_settings%rowtype;
  v_region uuid;
  v_next int;
  v_actor uuid := (select auth.uid());
  v_snapshot jsonb;
begin
  if v_actor is null then raise exception 'Authentication required'; end if;
  if not app_private.background_staff_can_manage_application(p_application_id) then raise exception 'Not authorized for this background check'; end if;
  select * into v_app from public.credential_applications where id=p_application_id for update;
  if v_app.id is null then raise exception 'Applicant not found'; end if;
  if v_app.workflow_state in ('declined','withdrawn','archived') then raise exception 'Background checks cannot be managed on a closed application'; end if;
  if not exists(select 1 from public.people where id=v_app.person_id and user_id is not null) then raise exception 'The applicant must create their credentialing account before a background check is requested'; end if;
  v_region:=coalesce(v_app.region_id,v_app.suggested_region_id);
  select * into v_settings from app_private.region_settings where region_id=v_region;
  select * into v_case from app_private.background_check_cases where application_id=p_application_id and is_current for update;

  if p_action='mark_requested' then
    if not coalesce(v_settings.background_enabled,false) then raise exception 'Background checks are not enabled for this region'; end if;
    if nullif(trim(v_settings.background_provider_name),'') is null or nullif(trim(v_settings.background_provider_admin_url),'') is null then raise exception 'Configure the regional background check provider first'; end if;
    v_snapshot:=jsonb_build_object(
      'providerName',v_settings.background_provider_name,'adminUrl',v_settings.background_provider_admin_url,
      'applicantFacingName',v_settings.background_applicant_facing_name,'applicantInstructions',v_settings.background_applicant_instructions,
      'supportText',v_settings.background_support_text,'requestMethod',v_settings.background_request_method,
      'invitationBehavior',v_settings.background_invitation_behavior
    );
    if v_case.id is null then
      select coalesce(max(case_number),0)+1 into v_next from app_private.background_check_cases where application_id=p_application_id;
      insert into app_private.background_check_cases(application_id,person_id,region_id,case_number,status,provider_snapshot,external_reference_id,requested_at,requested_by,created_by)
      values(p_application_id,v_app.person_id,v_region,v_next,'requested',v_snapshot,nullif(trim(coalesce(p_external_reference_id,'')),''),now(),v_actor,v_actor)
      returning * into v_case;
    elsif v_case.status='not_requested' then
      update app_private.background_check_cases set status='requested',provider_snapshot=v_snapshot,external_reference_id=nullif(trim(coalesce(p_external_reference_id,'')),''),requested_at=now(),requested_by=v_actor,updated_at=now() where id=v_case.id returning * into v_case;
    else raise exception 'A background check has already been requested for this applicant';
    end if;
    insert into app_private.background_check_events(case_id,application_id,actor_user_id,event_type,details)
    values(v_case.id,p_application_id,v_actor,'requested',jsonb_build_object('provider',v_settings.background_provider_name,'externalReferenceId',nullif(trim(coalesce(p_external_reference_id,'')),'')));
  elsif p_action='complete' then
    if v_case.id is null or v_case.status not in ('report_received','follow_up_required') then raise exception 'Upload the report before completing this requirement'; end if;
    if not exists(select 1 from app_private.background_check_reports where case_id=v_case.id and is_current) then raise exception 'Upload the report before completing this requirement'; end if;
    update app_private.background_check_cases set status='complete',completed_at=now(),completed_by=v_actor,follow_up_note=null,updated_at=now() where id=v_case.id returning * into v_case;
    insert into app_private.background_check_events(case_id,application_id,actor_user_id,event_type) values(v_case.id,p_application_id,v_actor,'completed');
  elsif p_action='follow_up_required' then
    if v_case.id is null or v_case.status not in ('report_received','follow_up_required') then raise exception 'A received report is required before follow-up can be recorded'; end if;
    if nullif(trim(coalesce(p_note,'')),'') is null then raise exception 'Add an internal follow-up note'; end if;
    update app_private.background_check_cases set status='follow_up_required',follow_up_note=trim(p_note),updated_at=now() where id=v_case.id returning * into v_case;
    insert into app_private.background_check_events(case_id,application_id,actor_user_id,event_type,details) values(v_case.id,p_application_id,v_actor,'follow_up_required',jsonb_build_object('note',trim(p_note)));
  elsif p_action='cancel_and_replace' then
    if v_case.id is null then raise exception 'No current background check exists'; end if;
    if nullif(trim(coalesce(p_note,'')),'') is null then raise exception 'Add a reason for replacing this request'; end if;
    update app_private.background_check_cases set status='cancelled',is_current=false,cancelled_at=now(),cancelled_by=v_actor,cancellation_note=trim(p_note),updated_at=now() where id=v_case.id;
    insert into app_private.background_check_events(case_id,application_id,actor_user_id,event_type,details) values(v_case.id,p_application_id,v_actor,'cancelled',jsonb_build_object('note',trim(p_note)));
    select coalesce(max(case_number),0)+1 into v_next from app_private.background_check_cases where application_id=p_application_id;
    insert into app_private.background_check_cases(application_id,person_id,region_id,case_number,status,provider_snapshot,created_by)
    values(p_application_id,v_app.person_id,v_region,v_next,'not_requested','{}'::jsonb,v_actor) returning * into v_case;
    insert into app_private.background_check_events(case_id,application_id,actor_user_id,event_type) values(v_case.id,p_application_id,v_actor,'replacement_created');
  else raise exception 'Unsupported background check action';
  end if;
  return public.current_staff_background_check(p_application_id);
end;
$$;
revoke execute on function public.staff_background_check_action(uuid,text,text,text) from public,anon;
grant execute on function public.staff_background_check_action(uuid,text,text,text) to authenticated;

create or replace function public.server_register_background_check_report(p_case_id uuid,p_storage_path text,p_filename text,p_mime_type text,p_byte_size bigint,p_actor_user_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_case app_private.background_check_cases%rowtype;
begin
  if current_user not in ('service_role','postgres') then raise exception 'Service role required'; end if;
  select * into v_case from app_private.background_check_cases where id=p_case_id and is_current for update;
  if v_case.id is null then raise exception 'Background check case not found'; end if;
  if not app_private.background_actor_can_manage(p_actor_user_id,v_case.region_id) then raise exception 'Actor is not authorized for this report'; end if;
  update app_private.background_check_reports set is_current=false where case_id=p_case_id and is_current;
  insert into app_private.background_check_reports(case_id,application_id,storage_path,filename,mime_type,byte_size,uploaded_by)
  values(p_case_id,v_case.application_id,p_storage_path,p_filename,p_mime_type,p_byte_size,p_actor_user_id);
  update app_private.background_check_cases set status='report_received',report_received_at=now(),report_received_by=p_actor_user_id,updated_at=now() where id=p_case_id;
  insert into app_private.background_check_events(case_id,application_id,actor_user_id,event_type,details)
  values(p_case_id,v_case.application_id,p_actor_user_id,'report_uploaded',jsonb_build_object('filename',p_filename));
  return jsonb_build_object('applicationId',v_case.application_id,'caseId',p_case_id,'status','report_received');
end;
$$;
revoke execute on function public.server_register_background_check_report(uuid,text,text,text,bigint,uuid) from public,anon,authenticated;
grant execute on function public.server_register_background_check_report(uuid,text,text,text,bigint,uuid) to service_role;

create or replace function public.server_background_check_report_path(p_case_id uuid,p_actor_user_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_case app_private.background_check_cases%rowtype; v_report app_private.background_check_reports%rowtype;
begin
  if current_user not in ('service_role','postgres') then raise exception 'Service role required'; end if;
  select * into v_case from app_private.background_check_cases where id=p_case_id and is_current;
  if v_case.id is null then raise exception 'Background check case not found'; end if;
  if not app_private.background_actor_can_manage(p_actor_user_id,v_case.region_id) then raise exception 'Actor is not authorized for this report'; end if;
  select * into v_report from app_private.background_check_reports where case_id=p_case_id and is_current order by created_at desc limit 1;
  if v_report.id is null then return null; end if;
  return jsonb_build_object('storagePath',v_report.storage_path,'filename',v_report.filename,'mimeType',v_report.mime_type);
end;
$$;
revoke execute on function public.server_background_check_report_path(uuid,uuid) from public,anon,authenticated;
grant execute on function public.server_background_check_report_path(uuid,uuid) to service_role;

create or replace function app_private.block_credential_completion_without_background()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.workflow_state='credentialed' and old.workflow_state is distinct from 'credentialed' and not exists(
    select 1 from app_private.background_check_cases c where c.application_id=new.id and c.is_current and c.status='complete'
  ) then raise exception 'Background check must be complete before credentialing can be finalized'; end if;
  return new;
end;
$$;
revoke execute on function app_private.block_credential_completion_without_background() from public,anon,authenticated;
drop trigger if exists credential_background_gate on public.credential_applications;
create trigger credential_background_gate before update of workflow_state on public.credential_applications
for each row execute function app_private.block_credential_completion_without_background();

create or replace function app_private.block_credential_board_approval_without_background()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.action_type='credential' and new.result='approved' and not exists(
    select 1 from app_private.background_check_cases c where c.application_id=new.application_id and c.is_current and c.status='complete'
  ) then raise exception 'Background check must be complete before credential board approval can be recorded'; end if;
  return new;
end;
$$;
revoke execute on function app_private.block_credential_board_approval_without_background() from public,anon,authenticated;
drop trigger if exists credential_board_background_gate on public.board_actions;
create trigger credential_board_background_gate before insert or update of result on public.board_actions
for each row execute function app_private.block_credential_board_approval_without_background();
