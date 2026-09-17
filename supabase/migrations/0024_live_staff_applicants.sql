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

create or replace function public.staff_transition_intake(
  p_application_id uuid,
  p_action text,
  p_district_id uuid default null,
  p_credential_type_code text default null,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
  v_app public.credential_applications%rowtype;
  v_region uuid;
  v_actor uuid := (select auth.uid());
  v_authorized boolean := false;
  v_new_state text;
  v_credential_type_id uuid;
  v_invite_token text;
  v_invite_hash text;
  v_invite_email text;
  v_invite_expires timestamptz;
  v_assignee uuid;
begin
  if v_actor is null then raise exception 'Authentication required'; end if;
  select * into v_app from public.credential_applications where id=p_application_id for update;
  if v_app.id is null then raise exception 'Applicant not found'; end if;
  v_region:=coalesce(v_app.region_id,v_app.suggested_region_id);
  if not app_private.current_staff_can_view_application(p_application_id) then raise exception 'Not authorized for this applicant'; end if;

  if p_action in ('confirm_routing_to_district','confirm_routing_with_exception','cm_decline_intake') then
    v_authorized:=app_private.user_is_national_admin() or app_private.user_has_role('credentialing_manager',v_region);
    if v_app.workflow_state<>'awaiting_routing' then raise exception 'This applicant is not awaiting routing'; end if;
  elsif p_action in ('dd_approve_intake','dd_decline_intake') then
    v_authorized:=app_private.user_is_national_admin() or app_private.user_has_role('credentialing_manager',v_region) or (coalesce(v_app.district_id,v_app.suggested_district_id) is not null and app_private.user_has_role('district_director',v_region,coalesce(v_app.district_id,v_app.suggested_district_id)));
    if v_app.workflow_state<>'awaiting_district_review' then raise exception 'This applicant is not awaiting District Director review'; end if;
  elsif p_action in ('red_approve_intake','red_decline_intake') then
    v_authorized:=app_private.user_is_national_admin() or app_private.user_has_role('credentialing_manager',v_region) or app_private.user_has_role('red',v_region);
    if v_app.workflow_state not in ('awaiting_red_review','red_exception_review') then raise exception 'This applicant is not awaiting RED review'; end if;
  else
    raise exception 'Unsupported intake action';
  end if;
  if not v_authorized then raise exception 'Your role cannot perform this action'; end if;

  if p_action in ('confirm_routing_to_district','confirm_routing_with_exception') then
    if p_district_id is null or not exists(select 1 from public.districts dx where dx.id=p_district_id and dx.region_id=v_region and dx.is_active) then raise exception 'Choose an active district in this region'; end if;
    update public.credential_applications
      set region_id=v_region,
          district_id=p_district_id,
          suggested_district_id=coalesce(suggested_district_id,p_district_id),
          workflow_state=case when p_action='confirm_routing_to_district' then 'awaiting_district_review' else 'red_exception_review' end,
          updated_at=now()
      where id=p_application_id;
    if p_action='confirm_routing_to_district' then
      select ra.user_id into v_assignee from public.role_assignments ra
      where ra.role_key='district_director' and ra.region_id=v_region and ra.district_id=p_district_id
        and ra.starts_at<=current_date and (ra.ends_at is null or ra.ends_at>=current_date)
      order by ra.created_at limit 1;
      if not exists(select 1 from public.review_assignments x where x.application_id=p_application_id and x.kind='district_review' and x.status='pending') then
        insert into public.review_assignments(application_id,kind,assignee_user_id,status)
        values(p_application_id,'district_review',v_assignee,'pending');
      end if;
      v_new_state:='awaiting_district_review';
    else
      select ra.user_id into v_assignee from public.role_assignments ra
      where ra.role_key='red' and ra.region_id=v_region and ra.starts_at<=current_date and (ra.ends_at is null or ra.ends_at>=current_date)
      order by ra.created_at limit 1;
      if not exists(select 1 from public.review_assignments x where x.application_id=p_application_id and x.kind='red_exception_review' and x.status='pending') then
        insert into public.review_assignments(application_id,kind,assignee_user_id,status)
        values(p_application_id,'red_exception_review',v_assignee,'pending');
      end if;
      v_new_state:='red_exception_review';
    end if;
  elsif p_action='cm_decline_intake' then
    if nullif(trim(coalesce(p_note,'')),'') is null then raise exception 'Add a note explaining the decline'; end if;
    update public.credential_applications set workflow_state='declined',updated_at=now() where id=p_application_id;
    v_new_state:='declined';
  elsif p_action='dd_approve_intake' then
    update public.credential_applications set workflow_state='awaiting_red_review',updated_at=now() where id=p_application_id;
    update public.review_assignments set status='completed',completed_at=now() where application_id=p_application_id and kind='district_review' and status='pending';
    select ra.user_id into v_assignee from public.role_assignments ra
    where ra.role_key='red' and ra.region_id=v_region and ra.starts_at<=current_date and (ra.ends_at is null or ra.ends_at>=current_date)
    order by ra.created_at limit 1;
    if not exists(select 1 from public.review_assignments x where x.application_id=p_application_id and x.kind='red_review' and x.status='pending') then
      insert into public.review_assignments(application_id,kind,assignee_user_id,status)
      values(p_application_id,'red_review',v_assignee,'pending');
    end if;
    v_new_state:='awaiting_red_review';
  elsif p_action='dd_decline_intake' then
    if nullif(trim(coalesce(p_note,'')),'') is null then raise exception 'Add a note explaining the decline'; end if;
    update public.credential_applications set workflow_state='declined',updated_at=now() where id=p_application_id;
    update public.review_assignments set status='completed',completed_at=now() where application_id=p_application_id and kind='district_review' and status='pending';
    v_new_state:='declined';
  elsif p_action='red_approve_intake' then
    select id into v_credential_type_id from public.credential_types where code=nullif(trim(p_credential_type_code),'') and is_active;
    if v_credential_type_id is null then raise exception 'Choose an active credential type'; end if;
    select lower(trim(p.email)) into v_invite_email from public.people p where p.id=v_app.person_id;
    if nullif(v_invite_email,'') is null then raise exception 'Applicant email is required before approval'; end if;
    v_invite_token:=encode(extensions.gen_random_bytes(32),'hex');
    v_invite_hash:=encode(extensions.digest(convert_to(v_invite_token,'UTF8'),'sha256'),'hex');
    v_invite_expires:=now()+interval '14 days';
    update public.application_invites set consumed_at=now() where application_id=p_application_id and consumed_at is null;
    insert into public.application_invites(application_id,email,token_hash,expires_at)
    values(p_application_id,v_invite_email,v_invite_hash,v_invite_expires);
    update public.credential_applications set credential_type_id=v_credential_type_id,workflow_state='invited',invited_at=now(),updated_at=now() where id=p_application_id;
    update public.review_assignments set status='completed',completed_at=now() where application_id=p_application_id and kind in ('red_review','red_exception_review') and status='pending';
    v_new_state:='invited';
  elsif p_action='red_decline_intake' then
    if nullif(trim(coalesce(p_note,'')),'') is null then raise exception 'Add a note explaining the decline'; end if;
    update public.credential_applications set workflow_state='declined',updated_at=now() where id=p_application_id;
    update public.review_assignments set status='completed',completed_at=now() where application_id=p_application_id and kind in ('red_review','red_exception_review') and status='pending';
    v_new_state:='declined';
  end if;

  insert into public.audit_events(person_id,application_id,actor_user_id,action,details)
  values(v_app.person_id,p_application_id,v_actor,p_action,jsonb_strip_nulls(jsonb_build_object(
    'note',nullif(trim(coalesce(p_note,'')),''),
    'district_id',p_district_id,
    'credential_type_code',nullif(trim(coalesce(p_credential_type_code,'')),'')
  )));

  return jsonb_build_object(
    'applicationId',p_application_id,
    'workflowState',v_new_state,
    'inviteToken',v_invite_token,
    'inviteEmail',v_invite_email,
    'inviteExpiresAt',v_invite_expires
  );
end;
$$;
revoke execute on function public.staff_transition_intake(uuid,text,uuid,text,text) from public,anon;
grant execute on function public.staff_transition_intake(uuid,text,uuid,text,text) to authenticated;

create or replace function public.staff_resend_application_invite(p_application_id uuid)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
  v_app public.credential_applications%rowtype;
  v_region uuid;
  v_token text;
  v_hash text;
  v_email text;
  v_actor uuid:=(select auth.uid());
  v_expires timestamptz;
begin
  if v_actor is null then raise exception 'Authentication required'; end if;
  select * into v_app from public.credential_applications where id=p_application_id for update;
  if v_app.id is null or v_app.workflow_state<>'invited' then raise exception 'This applicant is not waiting on an invite'; end if;
  v_region:=coalesce(v_app.region_id,v_app.suggested_region_id);
  if not (app_private.user_is_national_admin() or app_private.user_has_role('credentialing_manager',v_region) or app_private.user_has_role('red',v_region)) then raise exception 'Not authorized to resend this invite'; end if;
  select lower(trim(email)) into v_email from public.people where id=v_app.person_id;
  if nullif(v_email,'') is null then raise exception 'Applicant email is required'; end if;
  v_token:=encode(extensions.gen_random_bytes(32),'hex');
  v_hash:=encode(extensions.digest(convert_to(v_token,'UTF8'),'sha256'),'hex');
  v_expires:=now()+interval '14 days';
  update public.application_invites set consumed_at=now() where application_id=p_application_id and consumed_at is null;
  insert into public.application_invites(application_id,email,token_hash,expires_at) values(p_application_id,v_email,v_hash,v_expires);
  update public.credential_applications set invited_at=now(),updated_at=now() where id=p_application_id;
  insert into public.audit_events(person_id,application_id,actor_user_id,action,details)
  values(v_app.person_id,p_application_id,v_actor,'resend_invite',jsonb_build_object('email',v_email));
  return jsonb_build_object('applicationId',p_application_id,'inviteToken',v_token,'inviteEmail',v_email,'expiresAt',v_expires);
end;
$$;
revoke execute on function public.staff_resend_application_invite(uuid) from public,anon;
grant execute on function public.staff_resend_application_invite(uuid) to authenticated;
