create table if not exists app_private.staff_access_grants (
  email text primary key,
  role_key text not null,
  region_id uuid references public.regions(id),
  district_id uuid references public.districts(id),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (email = lower(trim(email)))
);

revoke all on app_private.staff_access_grants from public, anon, authenticated;
grant select, insert, update, delete on app_private.staff_access_grants to service_role;

insert into app_private.staff_access_grants(email, role_key, region_id, district_id)
select 'george@openbibleeast.org', 'credentialing_manager', r.id, null
from public.regions r
where r.code='east'
on conflict(email) do update set role_key=excluded.role_key, region_id=excluded.region_id, district_id=excluded.district_id, is_active=true, updated_at=now();

create or replace function app_private.provision_staff_access_from_auth()
returns trigger
language plpgsql
security definer
set search_path=''
as $$
declare
  v_grant app_private.staff_access_grants%rowtype;
  v_org uuid;
begin
  if new.email is null then return new; end if;
  select * into v_grant from app_private.staff_access_grants where email=lower(trim(new.email)) and is_active;
  if v_grant.email is null then return new; end if;
  select id into v_org from public.organizations where code='open_bible_churches';
  if v_org is null then raise exception 'Open Bible organization seed is missing'; end if;
  insert into public.user_accounts(id,email,status)
  values(new.id,lower(trim(new.email)),'active')
  on conflict(id) do update set email=excluded.email,status='active',updated_at=now();
  if not exists(
    select 1 from public.role_assignments ra
    where ra.user_id=new.id and ra.role_key=v_grant.role_key
      and ra.region_id is not distinct from v_grant.region_id
      and ra.district_id is not distinct from v_grant.district_id
      and ra.starts_at<=current_date and (ra.ends_at is null or ra.ends_at>=current_date)
  ) then
    insert into public.role_assignments(user_id,role_key,organization_id,region_id,district_id,starts_at)
    values(new.id,v_grant.role_key,v_org,v_grant.region_id,v_grant.district_id,current_date);
  end if;
  return new;
end;
$$;
revoke execute on function app_private.provision_staff_access_from_auth() from public,anon,authenticated;

drop trigger if exists provision_staff_access_from_auth on auth.users;
create trigger provision_staff_access_from_auth
after insert on auth.users
for each row execute function app_private.provision_staff_access_from_auth();

create or replace function app_private.current_staff_can_view_application(p_application_id uuid)
returns boolean
language sql
stable
security definer
set search_path=''
as $$
  with target as (
    select coalesce(a.region_id,a.suggested_region_id) as region_id,
           coalesce(a.district_id,a.suggested_district_id) as district_id
    from public.credential_applications a
    where a.id=p_application_id
  )
  select exists(select 1 from target) and (
    app_private.user_is_national_admin()
    or exists(select 1 from target t where app_private.user_has_role('credentialing_manager',t.region_id))
    or exists(select 1 from target t where app_private.user_has_role('regional_administrator',t.region_id))
    or exists(select 1 from target t where app_private.user_has_role('red',t.region_id))
    or exists(select 1 from target t where t.district_id is not null and app_private.user_has_role('district_director',t.region_id,t.district_id))
  );
$$;
revoke execute on function app_private.current_staff_can_view_application(uuid) from public,anon;
grant execute on function app_private.current_staff_can_view_application(uuid) to authenticated,service_role;

create or replace function public.current_staff_applicant_queue()
returns jsonb
language plpgsql
stable
security definer
set search_path=''
as $$
declare v_result jsonb;
begin
  if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
  if not exists(select 1 from public.user_accounts ua where ua.id=(select auth.uid()) and ua.status='active') then raise exception 'Active staff account required'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'applicationId',a.id,'displayId',a.display_id,
    'applicantName',coalesce(nullif(p.preferred_name,''),nullif(p.legal_name,''),'Applicant'),
    'email',coalesce(p.email,''),'workflowState',a.workflow_state,
    'credentialTypeCode',ct.code,'credentialTypeName',ct.name,
    'regionId',coalesce(a.region_id,a.suggested_region_id),'regionCode',r.code,'regionName',r.name,
    'districtId',coalesce(a.district_id,a.suggested_district_id),'districtCode',d.code,'districtName',d.name,
    'submittedAt',a.submitted_getting_acquainted_at,'updatedAt',a.updated_at,
    'needsDistrict',(coalesce(a.district_id,a.suggested_district_id) is null),
    'hasOpenException',exists(select 1 from public.exception_cases ec where ec.application_id=a.id and ec.status not in ('resolved','cleared','cancelled')),
    'referencesStatus',(select rs.status from public.reference_sets rs where rs.application_id=a.id limit 1),
    'doctrineStatus',(select da.status from public.doctrine_attempts da where da.application_id=a.id order by da.attempt_number desc limit 1)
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
revoke execute on function public.current_staff_applicant_queue() from public,anon;
grant execute on function public.current_staff_applicant_queue() to authenticated;

create or replace function public.current_staff_applicant(p_application_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path=''
as $$
declare v_result jsonb;
begin
  if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
  if not app_private.current_staff_can_view_application(p_application_id) then return null; end if;
  select jsonb_build_object(
    'applicationId',a.id,'displayId',a.display_id,
    'applicantName',coalesce(nullif(p.preferred_name,''),nullif(p.legal_name,''),'Applicant'),
    'email',coalesce(p.email,''),'phone',coalesce(p.phone,''),'workflowState',a.workflow_state,
    'priorWorkflowState',a.prior_workflow_state,'submittedAt',a.submitted_getting_acquainted_at,'updatedAt',a.updated_at,
    'credentialTypeId',a.credential_type_id,'credentialTypeCode',ct.code,'credentialTypeName',ct.name,
    'regionId',coalesce(a.region_id,a.suggested_region_id),'regionCode',r.code,'regionName',r.name,
    'districtId',coalesce(a.district_id,a.suggested_district_id),'districtCode',d.code,'districtName',d.name,
    'gettingAcquaintedAnswers',coalesce((select fs.answers from public.form_submissions fs join public.form_templates ft on ft.id=fs.form_template_id where fs.application_id=a.id and ft.form_key='getting_acquainted' and fs.status='submitted' order by fs.submitted_at desc nulls last,fs.created_at desc limit 1),'{}'::jsonb),
    'hasOpenException',exists(select 1 from public.exception_cases ec where ec.application_id=a.id and ec.status not in ('resolved','cleared','cancelled')),
    'exceptionKinds',coalesce((select jsonb_agg(jsonb_build_object('kind',ec.exception_kind,'status',ec.status,'triggerSource',ec.trigger_source) order by ec.created_at) from public.exception_cases ec where ec.application_id=a.id),'[]'::jsonb),
    'districtOptions',coalesce((select jsonb_agg(jsonb_build_object('id',dx.id,'code',dx.code,'name',dx.name) order by dx.code) from public.districts dx where dx.region_id=coalesce(a.region_id,a.suggested_region_id) and dx.is_active),'[]'::jsonb),
    'credentialTypeOptions',coalesce((select jsonb_agg(jsonb_build_object('id',cx.id,'code',cx.code,'name',cx.name) order by cx.name) from public.credential_types cx where cx.is_active),'[]'::jsonb),
    'referencesStatus',(select rs.status from public.reference_sets rs where rs.application_id=a.id limit 1),
    'doctrineStatus',(select da.status from public.doctrine_attempts da where da.application_id=a.id order by da.attempt_number desc limit 1),
    'history',coalesce((select jsonb_agg(jsonb_build_object('action',ae.action,'at',ae.created_at,'details',ae.details) order by ae.created_at desc) from public.audit_events ae where ae.application_id=a.id),'[]'::jsonb)
  ) into v_result
  from public.credential_applications a
  join public.people p on p.id=a.person_id
  left join public.credential_types ct on ct.id=a.credential_type_id
  left join public.regions r on r.id=coalesce(a.region_id,a.suggested_region_id)
  left join public.districts d on d.id=coalesce(a.district_id,a.suggested_district_id)
  where a.id=p_application_id;
  return v_result;
end;
$$;
revoke execute on function public.current_staff_applicant(uuid) from public,anon;
grant execute on function public.current_staff_applicant(uuid) to authenticated;