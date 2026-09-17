-- Simplify staff management around the applicant card and restore persistent notes.
-- Also adds self-service account profile support.

alter table public.user_accounts
  add column if not exists display_name text;

update public.user_accounts ua
set display_name=coalesce(
  nullif(trim(ua.display_name),''),
  nullif(trim(au.raw_user_meta_data->>'full_name'),''),
  nullif(trim(p.preferred_name),''),
  nullif(trim(p.legal_name),'')
)
from auth.users au
left join public.people p on p.user_id=au.id
where ua.id=au.id
  and nullif(trim(coalesce(ua.display_name,'')),'') is null;

create table if not exists app_private.applicant_staff_notes (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.credential_applications(id) on delete cascade,
  person_id uuid not null references public.people(id) on delete cascade,
  stage_key text,
  body text not null,
  created_by uuid not null references public.user_accounts(id),
  created_at timestamptz not null default now(),
  check (length(trim(body)) between 1 and 5000),
  check (stage_key is null or (length(stage_key) <= 64 and stage_key ~ '^[a-z0-9_:-]+$'))
);

create index if not exists applicant_staff_notes_application_idx
  on app_private.applicant_staff_notes(application_id,created_at desc);
create index if not exists applicant_staff_notes_person_idx
  on app_private.applicant_staff_notes(person_id);
create index if not exists applicant_staff_notes_created_by_idx
  on app_private.applicant_staff_notes(created_by);

revoke all on app_private.applicant_staff_notes from public,anon,authenticated;
grant select,insert,update,delete on app_private.applicant_staff_notes to service_role;

create or replace function app_private.audit_stage_key(p_action text)
returns text
language sql
immutable
set search_path=''
as $$
  select case
    when p_action like 'note:%' then substring(p_action from 6)
    when p_action in ('submit_getting_acquainted','confirm_routing_to_district','confirm_routing_with_exception','cm_decline_intake') or p_action like '%routing%' then 'intake'
    when p_action like 'dd_%' then 'district'
    when p_action like 'red_%' then 'red'
    when p_action like '%reference%' then 'references'
    when p_action like '%doctrine%' then 'doctrine'
    when p_action like '%sit_waiver%' then 'info_forms'
    when p_action like '%background%' then 'background'
    when p_action like '%packet%' then 'review'
    when p_action like '%committee%' or p_action like '%interview%' then 'interview'
    when p_action like 'board_%' then 'board'
    when p_action like 'national_%' or p_action='issue_credential' then 'national'
    else null
  end;
$$;

create or replace function app_private.staff_applicant_notes_json(p_application_id uuid)
returns jsonb
language sql
stable
security definer
set search_path=''
as $$
  with notes as (
    select
      n.id::text as id,
      n.stage_key,
      n.body,
      n.created_at as at,
      coalesce(nullif(ua.display_name,''),ua.email,'Staff') as actor,
      false as from_workflow
    from app_private.applicant_staff_notes n
    left join public.user_accounts ua on ua.id=n.created_by
    where n.application_id=p_application_id

    union all

    select
      'audit:'||ae.id::text as id,
      app_private.audit_stage_key(ae.action) as stage_key,
      ae.details->>'note' as body,
      ae.created_at as at,
      coalesce(nullif(ua.display_name,''),ua.email,'Staff') as actor,
      true as from_workflow
    from public.audit_events ae
    left join public.user_accounts ua on ua.id=ae.actor_user_id
    where ae.application_id=p_application_id
      and ae.details ? 'note'
      and nullif(trim(ae.details->>'note'),'') is not null
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',id,
    'stageKey',stage_key,
    'body',body,
    'at',at,
    'actor',actor,
    'fromWorkflow',from_workflow
  ) order by at desc),'[]'::jsonb)
  from notes;
$$;

create or replace function app_private.add_staff_applicant_note(
  p_application_id uuid,
  p_body text,
  p_stage_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
  v_actor uuid:=(select auth.uid());
  v_person uuid;
  v_body text:=trim(coalesce(p_body,''));
  v_stage text:=nullif(trim(coalesce(p_stage_key,'')),'');
begin
  if v_actor is null then raise exception 'Authentication required'; end if;
  if not exists(select 1 from public.user_accounts where id=v_actor and status='active') then
    raise exception 'Active staff account required';
  end if;
  if not app_private.current_staff_can_view_application(p_application_id) then
    raise exception 'Not authorized for this applicant';
  end if;
  if v_body='' then raise exception 'Write a note first'; end if;
  if length(v_body)>5000 then raise exception 'Note is too long'; end if;
  if v_stage is not null and (length(v_stage)>64 or v_stage !~ '^[a-z0-9_:-]+$') then
    raise exception 'Invalid step';
  end if;

  select person_id into v_person from public.credential_applications where id=p_application_id;
  if v_person is null then raise exception 'Applicant not found'; end if;

  insert into app_private.applicant_staff_notes(application_id,person_id,stage_key,body,created_by)
  values(p_application_id,v_person,v_stage,v_body,v_actor);

  insert into public.audit_events(person_id,application_id,actor_user_id,action,details)
  values(v_person,p_application_id,v_actor,coalesce('note:'||v_stage,'note:file'),jsonb_build_object('staff_note',true));

  return app_private.staff_applicant_notes_json(p_application_id);
end;
$$;

create or replace function app_private.current_staff_applicant_notes(p_application_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path=''
as $$
begin
  if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
  if not app_private.current_staff_can_view_application(p_application_id) then
    raise exception 'Not authorized for this applicant';
  end if;
  return app_private.staff_applicant_notes_json(p_application_id);
end;
$$;

create or replace function app_private.current_account_settings()
returns jsonb
language plpgsql
stable
security definer
set search_path=''
as $$
declare
  v_user uuid:=(select auth.uid());
  v_result jsonb;
begin
  if v_user is null then raise exception 'Authentication required'; end if;

  select jsonb_build_object(
    'userId',au.id,
    'name',coalesce(
      nullif(trim(ua.display_name),''),
      nullif(trim(au.raw_user_meta_data->>'full_name'),''),
      nullif(trim(p.preferred_name),''),
      nullif(trim(p.legal_name),''),
      au.email
    ),
    'email',coalesce(au.email,''),
    'pendingEmail',nullif(au.email_change,''),
    'isStaff',exists(
      select 1 from public.role_assignments ra
      where ra.user_id=v_user
        and ra.starts_at<=current_date
        and (ra.ends_at is null or ra.ends_at>=current_date)
    )
  ) into v_result
  from auth.users au
  left join public.user_accounts ua on ua.id=au.id
  left join public.people p on p.user_id=au.id
  where au.id=v_user;

  return v_result;
end;
$$;

create or replace function app_private.save_current_account_display_name(p_name text)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
  v_user uuid:=(select auth.uid());
  v_name text:=trim(coalesce(p_name,''));
  v_email text;
begin
  if v_user is null then raise exception 'Authentication required'; end if;
  if length(v_name)<2 then raise exception 'Enter your name'; end if;
  if length(v_name)>120 then raise exception 'Name is too long'; end if;

  select lower(email) into v_email from auth.users where id=v_user;
  if v_email is null then raise exception 'Account not found'; end if;

  insert into public.user_accounts(id,email,status,display_name)
  values(v_user,v_email,'active',v_name)
  on conflict(id) do update set display_name=excluded.display_name,updated_at=now();

  update public.people
  set preferred_name=v_name,updated_at=now()
  where user_id=v_user;

  update app_private.staff_access_grants
  set display_name=v_name,updated_at=now()
  where email=v_email;

  return jsonb_build_object('name',v_name,'email',v_email);
end;
$$;

create or replace function app_private.sync_auth_email_to_credentialing()
returns trigger
language plpgsql
security definer
set search_path=''
as $$
declare
  v_old_email text:=lower(trim(coalesce(old.email,'')));
  v_new_email text:=lower(trim(coalesce(new.email,'')));
  v_grant app_private.staff_access_grants%rowtype;
begin
  if v_new_email='' or v_old_email=v_new_email then return new; end if;

  update public.user_accounts
  set email=v_new_email,updated_at=now()
  where id=new.id;

  update public.people
  set email=v_new_email,updated_at=now()
  where user_id=new.id;

  select * into v_grant
  from app_private.staff_access_grants
  where email=v_old_email
  for update;

  if v_grant.email is not null then
    insert into app_private.staff_access_grants(
      email,role_key,region_id,district_id,is_active,created_at,updated_at,
      display_name,invited_by,invited_at,password_setup_completed_at
    )
    values(
      v_new_email,v_grant.role_key,v_grant.region_id,v_grant.district_id,v_grant.is_active,
      v_grant.created_at,now(),v_grant.display_name,v_grant.invited_by,v_grant.invited_at,
      v_grant.password_setup_completed_at
    )
    on conflict(email) do update set
      is_active=true,
      display_name=coalesce(nullif(app_private.staff_access_grants.display_name,''),excluded.display_name),
      password_setup_completed_at=coalesce(app_private.staff_access_grants.password_setup_completed_at,excluded.password_setup_completed_at),
      updated_at=now();

    update app_private.staff_access_grants
    set is_active=false,updated_at=now()
    where email=v_old_email;
  end if;

  return new;
end;
$$;

drop trigger if exists sync_auth_email_to_credentialing on auth.users;
create trigger sync_auth_email_to_credentialing
after update of email on auth.users
for each row
when (old.email is distinct from new.email)
execute function app_private.sync_auth_email_to_credentialing();

create or replace function public.current_account_settings()
returns jsonb
language sql
stable
security invoker
set search_path=''
as $$ select app_private.current_account_settings(); $$;

create or replace function public.save_current_account_display_name(p_name text)
returns jsonb
language sql
security invoker
set search_path=''
as $$ select app_private.save_current_account_display_name(p_name); $$;

create or replace function public.current_staff_applicant_notes(p_application_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path=''
as $$ select app_private.current_staff_applicant_notes(p_application_id); $$;

create or replace function public.add_staff_applicant_note(
  p_application_id uuid,
  p_body text,
  p_stage_key text default null
)
returns jsonb
language sql
security invoker
set search_path=''
as $$ select app_private.add_staff_applicant_note(p_application_id,p_body,p_stage_key); $$;

-- Enrich the applicant list so the card can show a calm next-action pointer and
-- step statuses without separate queue tabs.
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
  if not exists(select 1 from public.user_accounts ua where ua.id=(select auth.uid()) and ua.status='active') then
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
      where ec.application_id=a.id and ec.status not in ('resolved','cleared','cancelled')
    ),
    'referencesStatus',(select rs.status from public.reference_sets rs where rs.application_id=a.id limit 1),
    'doctrineStatus',(select da.status from public.doctrine_attempts da where da.application_id=a.id order by da.attempt_number desc limit 1),
    'backgroundStatus',(select bc.status from app_private.background_check_cases bc where bc.application_id=a.id and bc.is_current order by bc.case_number desc limit 1),
    'sitWaiverStatus',(select sw.status from app_private.sit_waiver_cases sw where sw.application_id=a.id limit 1),
    'packetStatus',(select cp.status from app_private.credential_packets cp where cp.application_id=a.id and cp.packet_type='interview' order by cp.version desc limit 1),
    'committeeStatus',(select ic.status from app_private.interview_committees ic where ic.application_id=a.id and ic.status<>'cancelled' order by ic.created_at desc limit 1),
    'interviewStatus',(select s.status from app_private.interview_sessions s where s.application_id=a.id order by s.created_at desc limit 1),
    'drOpenCount',(select count(*) from public.divorce_remarriage_cases dr where dr.application_id=a.id and dr.status not in ('resolved_approved','cancelled')),
    'noteCount',(
      (select count(*) from app_private.applicant_staff_notes n where n.application_id=a.id)
      +
      (select count(*) from public.audit_events ae where ae.application_id=a.id and ae.details ? 'note' and nullif(trim(ae.details->>'note'),'') is not null)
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

revoke all on function app_private.audit_stage_key(text) from public;
revoke all on function app_private.staff_applicant_notes_json(uuid) from public;
revoke all on function app_private.add_staff_applicant_note(uuid,text,text) from public;
revoke all on function app_private.current_staff_applicant_notes(uuid) from public;
revoke all on function app_private.current_account_settings() from public;
revoke all on function app_private.save_current_account_display_name(text) from public;
revoke all on function app_private.sync_auth_email_to_credentialing() from public;

grant execute on function app_private.add_staff_applicant_note(uuid,text,text) to authenticated;
grant execute on function app_private.current_staff_applicant_notes(uuid) to authenticated;
grant execute on function app_private.current_account_settings() to authenticated;
grant execute on function app_private.save_current_account_display_name(text) to authenticated;

revoke all on function public.current_account_settings() from public,anon;
revoke all on function public.save_current_account_display_name(text) from public,anon;
revoke all on function public.current_staff_applicant_notes(uuid) from public,anon;
revoke all on function public.add_staff_applicant_note(uuid,text,text) from public,anon;

grant execute on function public.current_account_settings() to authenticated;
grant execute on function public.save_current_account_display_name(text) to authenticated;
grant execute on function public.current_staff_applicant_notes(uuid) to authenticated;
grant execute on function public.add_staff_applicant_note(uuid,text,text) to authenticated;

revoke all on function public.current_staff_applicant_queue() from public,anon;
grant execute on function public.current_staff_applicant_queue() to authenticated;
