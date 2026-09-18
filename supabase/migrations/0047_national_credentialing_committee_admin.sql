-- National Credentialing Committee Admin
-- Operational national role for files handed off after Regional Board action.
-- This role is intentionally distinct from the Master Administrator.

insert into public.roles(key,name)
values('national_credentialing_committee_admin','National Credentialing Committee Admin')
on conflict(key) do update set name=excluded.name;

alter table public.role_assignments drop constraint if exists role_scope_check;
alter table public.role_assignments add constraint role_scope_check check (
  case role_key
    when 'national_administrator' then region_id is null and district_id is null
    when 'national_credentialing_committee_admin' then region_id is null and district_id is null
    when 'district_director' then region_id is not null and district_id is not null
    when 'red' then region_id is not null and district_id is null
    when 'credentialing_manager' then region_id is not null and district_id is null
    when 'regional_administrator' then region_id is not null and district_id is null
    when 'interview_coordinator' then region_id is not null and district_id is null
    when 'doctrinal_reviewer' then region_id is not null
    when 'advocate' then region_id is not null
    else false
  end
);

create or replace function app_private.actor_can_create_staff_role(
  p_actor uuid,
  p_role_key text,
  p_region_id uuid
)
returns boolean
language plpgsql
stable
security definer
set search_path=''
as $$
begin
  if app_private.actor_is_national_staff_admin(p_actor) then
    return p_role_key in (
      'national_administrator','national_credentialing_committee_admin',
      'regional_administrator','credentialing_manager','red','district_director',
      'doctrinal_reviewer','interview_coordinator','advocate'
    );
  end if;

  if exists(
    select 1 from public.role_assignments ra
    where ra.user_id=p_actor and ra.role_key='red' and ra.region_id=p_region_id
      and ra.starts_at<=current_date and (ra.ends_at is null or ra.ends_at>=current_date)
  ) then
    return p_role_key in (
      'regional_administrator','credentialing_manager','district_director',
      'doctrinal_reviewer','interview_coordinator','advocate'
    );
  end if;

  if exists(
    select 1 from public.role_assignments ra
    where ra.user_id=p_actor and ra.role_key='credentialing_manager' and ra.region_id=p_region_id
      and ra.starts_at<=current_date and (ra.ends_at is null or ra.ends_at>=current_date)
  ) then
    return p_role_key in (
      'credentialing_manager','district_director','doctrinal_reviewer',
      'interview_coordinator','advocate'
    );
  end if;

  return false;
end;
$$;

create or replace function app_private.current_staff_account_admin_context()
returns jsonb
language plpgsql
stable
security definer
set search_path=''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_is_master boolean := false;
  v_managed_regions jsonb := '[]'::jsonb;
  v_roles jsonb := '[]'::jsonb;
  v_accounts jsonb := '[]'::jsonb;
begin
  if v_actor is null then raise exception 'Authentication required'; end if;

  v_is_master:=app_private.actor_is_national_staff_admin(v_actor);
  if not v_is_master and not exists(
    select 1 from public.role_assignments ra
    where ra.user_id=v_actor and ra.role_key in ('red','credentialing_manager')
      and ra.starts_at<=current_date and (ra.ends_at is null or ra.ends_at>=current_date)
  ) then
    return null;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'regionId',r.id,'code',r.code,'name',r.name,
    'districts',coalesce((
      select jsonb_agg(jsonb_build_object('districtId',d.id,'code',d.code,'name',d.name) order by d.name)
      from public.districts d where d.region_id=r.id and d.is_active
    ),'[]'::jsonb)
  ) order by r.name),'[]'::jsonb)
  into v_managed_regions
  from public.regions r
  where v_is_master
     or exists(
       select 1 from public.role_assignments ra
       where ra.user_id=v_actor and ra.region_id=r.id
         and ra.role_key in ('red','credentialing_manager')
         and ra.starts_at<=current_date and (ra.ends_at is null or ra.ends_at>=current_date)
     );

  if v_is_master then
    v_roles:=jsonb_build_array(
      'national_administrator','national_credentialing_committee_admin',
      'red','regional_administrator','credentialing_manager',
      'district_director','doctrinal_reviewer','interview_coordinator','advocate'
    );
  elsif exists(
    select 1 from public.role_assignments ra
    where ra.user_id=v_actor and ra.role_key='red'
      and ra.starts_at<=current_date and (ra.ends_at is null or ra.ends_at>=current_date)
  ) then
    v_roles:=jsonb_build_array(
      'regional_administrator','credentialing_manager','district_director',
      'doctrinal_reviewer','interview_coordinator','advocate'
    );
  else
    v_roles:=jsonb_build_array(
      'credentialing_manager','district_director','doctrinal_reviewer',
      'interview_coordinator','advocate'
    );
  end if;

  select coalesce(jsonb_agg(row_data order by lower(row_data->>'name'),lower(row_data->>'email')),'[]'::jsonb)
  into v_accounts
  from (
    select jsonb_build_object(
      'userId',ua.id,
      'name',coalesce(nullif(sag.display_name,''),nullif(au.raw_user_meta_data->>'full_name',''),ua.email),
      'email',ua.email,
      'roleKey',ra.role_key,
      'regionId',ra.region_id,
      'regionName',r.name,
      'districtId',ra.district_id,
      'districtName',d.name,
      'status',case when ua.status='active' then 'active' else ua.status end,
      'emailConfirmed',au.email_confirmed_at is not null,
      'mustSetPassword',coalesce(sag.is_active and sag.password_setup_completed_at is null,false),
      'passwordSetupCompletedAt',sag.password_setup_completed_at,
      'invitedAt',sag.invited_at
    ) as row_data
    from public.role_assignments ra
    join public.user_accounts ua on ua.id=ra.user_id
    left join auth.users au on au.id=ua.id
    left join app_private.staff_access_grants sag on sag.email=lower(ua.email)
    left join public.regions r on r.id=ra.region_id
    left join public.districts d on d.id=ra.district_id
    where ra.starts_at<=current_date and (ra.ends_at is null or ra.ends_at>=current_date)
      and ra.role_key in (
        'national_administrator','national_credentialing_committee_admin',
        'regional_administrator','credentialing_manager','red','district_director',
        'doctrinal_reviewer','interview_coordinator','advocate'
      )
      and (
        v_is_master
        or ra.region_id in (
          select x.region_id
          from public.role_assignments x
          where x.user_id=v_actor and x.role_key in ('red','credentialing_manager')
            and x.starts_at<=current_date and (x.ends_at is null or x.ends_at>=current_date)
        )
      )

    union all

    select jsonb_build_object(
      'userId',null,
      'name',coalesce(nullif(sag.display_name,''),sag.email),
      'email',sag.email,
      'roleKey',sag.role_key,
      'regionId',sag.region_id,
      'regionName',r.name,
      'districtId',sag.district_id,
      'districtName',d.name,
      'status','invited',
      'emailConfirmed',false,
      'mustSetPassword',true,
      'passwordSetupCompletedAt',sag.password_setup_completed_at,
      'invitedAt',sag.invited_at
    )
    from app_private.staff_access_grants sag
    left join public.regions r on r.id=sag.region_id
    left join public.districts d on d.id=sag.district_id
    where sag.is_active
      and not exists(select 1 from public.user_accounts ua where lower(ua.email)=sag.email)
      and (
        v_is_master
        or sag.region_id in (
          select x.region_id
          from public.role_assignments x
          where x.user_id=v_actor and x.role_key in ('red','credentialing_manager')
            and x.starts_at<=current_date and (x.ends_at is null or x.ends_at>=current_date)
        )
      )
  ) q;

  return jsonb_build_object(
    'isMaster',v_is_master,
    'managedRegions',v_managed_regions,
    'rolesCreatable',v_roles,
    'accounts',v_accounts
  );
end;
$$;

create or replace function app_private.server_prepare_staff_invite(
  p_actor_user_id uuid,
  p_name text,
  p_email text,
  p_role_key text,
  p_region_id uuid default null,
  p_district_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
  v_email text := lower(trim(coalesce(p_email,'')));
  v_name text := trim(coalesce(p_name,''));
  v_actor_email text;
  v_existing app_private.staff_access_grants%rowtype;
  v_auth_user uuid;
  v_org uuid;
  v_is_master boolean;
begin
  if p_actor_user_id is null or not exists(
    select 1 from public.user_accounts ua where ua.id=p_actor_user_id and ua.status='active'
  ) then raise exception 'Active staff account required'; end if;
  if v_name='' then raise exception 'Name is required'; end if;
  if v_email='' or position('@' in v_email)<=1 then raise exception 'Enter a valid email address'; end if;
  if not exists(select 1 from public.roles where key=p_role_key) then raise exception 'Unknown staff role'; end if;

  select lower(email) into v_actor_email from public.user_accounts where id=p_actor_user_id;
  if v_actor_email=v_email then raise exception 'Use a different email address; you cannot invite or change your own access here'; end if;

  v_is_master:=app_private.actor_is_national_staff_admin(p_actor_user_id);

  if p_role_key in ('national_administrator','national_credentialing_committee_admin') then
    if not v_is_master then raise exception 'Only a master administrator can add National staff'; end if;
    p_region_id:=null;
    p_district_id:=null;
  else
    if p_region_id is null or not exists(select 1 from public.regions where id=p_region_id) then
      raise exception 'Choose a valid region';
    end if;
    if not app_private.actor_can_manage_region_staff(p_actor_user_id,p_region_id) then
      raise exception 'You can only manage staff in your assigned region';
    end if;
    if not app_private.actor_can_create_staff_role(p_actor_user_id,p_role_key,p_region_id) then
      raise exception 'Your role cannot create that staff role';
    end if;

    if p_role_key='district_director' then
      if p_district_id is null or not exists(
        select 1 from public.districts d where d.id=p_district_id and d.region_id=p_region_id and d.is_active
      ) then raise exception 'Choose an active district in this region'; end if;
    else
      p_district_id:=null;
    end if;
  end if;

  if not app_private.actor_can_create_staff_role(p_actor_user_id,p_role_key,p_region_id) then
    raise exception 'Your role cannot create that staff role';
  end if;

  select * into v_existing from app_private.staff_access_grants where email=v_email for update;
  if v_existing.email is not null and v_existing.password_setup_completed_at is not null then
    raise exception 'That person already has completed staff access';
  end if;

  if v_existing.email is null and exists(
    select 1
    from public.user_accounts ua
    join public.role_assignments ra on ra.user_id=ua.id
    where lower(ua.email)=v_email
      and ra.starts_at<=current_date and (ra.ends_at is null or ra.ends_at>=current_date)
  ) then
    raise exception 'That email already has staff access';
  end if;

  insert into app_private.staff_access_grants(
    email,role_key,region_id,district_id,is_active,display_name,invited_by,invited_at,password_setup_completed_at,updated_at
  ) values(
    v_email,p_role_key,p_region_id,p_district_id,true,v_name,p_actor_user_id,now(),null,now()
  )
  on conflict(email) do update set
    role_key=excluded.role_key,
    region_id=excluded.region_id,
    district_id=excluded.district_id,
    is_active=true,
    display_name=excluded.display_name,
    invited_by=excluded.invited_by,
    invited_at=now(),
    password_setup_completed_at=null,
    updated_at=now();

  select id into v_auth_user from auth.users where lower(email)=v_email limit 1;

  if v_auth_user is not null then
    select id into v_org from public.organizations where code='open_bible_churches' limit 1;
    if v_org is null then raise exception 'Open Bible organization seed is missing'; end if;

    insert into public.user_accounts(id,email,status)
    values(v_auth_user,v_email,'active')
    on conflict(id) do update set email=excluded.email,status='active',updated_at=now();

    update public.role_assignments
    set ends_at=current_date-1
    where user_id=v_auth_user
      and starts_at<=current_date and (ends_at is null or ends_at>=current_date)
      and role_key in (
        'national_administrator','national_credentialing_committee_admin',
        'regional_administrator','credentialing_manager','red','district_director',
        'doctrinal_reviewer','interview_coordinator','advocate'
      )
      and not (
        role_key=p_role_key
        and region_id is not distinct from p_region_id
        and district_id is not distinct from p_district_id
      );

    if not exists(
      select 1 from public.role_assignments
      where user_id=v_auth_user and role_key=p_role_key
        and region_id is not distinct from p_region_id
        and district_id is not distinct from p_district_id
        and starts_at<=current_date and (ends_at is null or ends_at>=current_date)
    ) then
      insert into public.role_assignments(
        user_id,role_key,organization_id,region_id,district_id,starts_at,granted_by
      ) values(
        v_auth_user,p_role_key,v_org,p_region_id,p_district_id,current_date,p_actor_user_id
      );
    end if;
  end if;

  return jsonb_build_object(
    'name',v_name,'email',v_email,'roleKey',p_role_key,
    'regionId',p_region_id,'districtId',p_district_id,
    'existingAuthUser',v_auth_user is not null
  );
end;
$$;

create or replace function app_private.current_staff_context()
returns jsonb
language sql
stable
security definer
set search_path=''
as $$
  with active_roles as (
    select ua.id as user_id,ua.email,ra.role_key,ra.region_id,ra.district_id
    from public.user_accounts ua
    join public.role_assignments ra on ra.user_id=ua.id
    where ua.id=(select auth.uid())
      and ua.status='active'
      and ra.starts_at<=current_date
      and (ra.ends_at is null or ra.ends_at>=current_date)
      and ra.role_key in (
        'national_administrator','national_credentialing_committee_admin',
        'credentialing_manager','red','regional_administrator','district_director',
        'interview_coordinator','doctrinal_reviewer','advocate'
      )
  ),
  aggregate_context as (
    select
      (array_agg(user_id))[1] as user_id,
      max(email) as email,
      count(*) as role_count,
      jsonb_agg(
        jsonb_build_object('role',role_key,'regionId',region_id,'districtId',district_id)
        order by role_key
      ) as roles,
      bool_or(role_key in ('national_administrator','red','credentialing_manager')) as can_manage_accounts
    from active_roles
  )
  select case when role_count=0 then null else jsonb_build_object(
    'userId',user_id,
    'email',email,
    'roles',roles,
    'mustSetPassword',coalesce((
      select sag.is_active and sag.password_setup_completed_at is null
      from app_private.staff_access_grants sag
      where sag.email=lower(aggregate_context.email)
      limit 1
    ),false),
    'canManageAccounts',can_manage_accounts
  ) end
  from aggregate_context;
$$;

create or replace function app_private.user_has_role(
  p_role text,
  p_region_id uuid,
  p_district_id uuid default null
)
returns boolean
language sql
stable
security definer
set search_path=''
as $$
  select case
    when p_role='national_administrator' then app_private.user_is_national_admin()
    when p_role='national_credentialing_committee_admin' then exists(
      select 1
      from public.role_assignments ra
      where ra.user_id=(select auth.uid())
        and ra.role_key='national_credentialing_committee_admin'
        and ra.starts_at<=current_date
        and (ra.ends_at is null or ra.ends_at>=current_date)
        and ra.region_id is null
        and ra.district_id is null
    )
    when p_role='district_director' then exists(
      select 1 from public.role_assignments ra
      where ra.user_id=(select auth.uid())
        and ra.role_key='district_director'
        and ra.starts_at<=current_date
        and (ra.ends_at is null or ra.ends_at>=current_date)
        and p_district_id is not null
        and ra.district_id is not distinct from p_district_id
        and ra.region_id is not distinct from p_region_id
    )
    when p_role in (
      'red','credentialing_manager','regional_administrator',
      'interview_coordinator','doctrinal_reviewer','advocate'
    ) then exists(
      select 1 from public.role_assignments ra
      where ra.user_id=(select auth.uid())
        and ra.role_key=p_role
        and ra.starts_at<=current_date
        and (ra.ends_at is null or ra.ends_at>=current_date)
        and p_region_id is not null
        and ra.region_id is not distinct from p_region_id
    )
    else false
  end;
$$;

create or replace function app_private.current_staff_can_view_application(p_application_id uuid)
returns boolean
language sql
stable
security definer
set search_path=''
as $$
  with target as (
    select
      coalesce(a.region_id,a.suggested_region_id) as region_id,
      coalesce(a.district_id,a.suggested_district_id) as district_id,
      a.workflow_state
    from public.credential_applications a
    where a.id=p_application_id
  )
  select exists(select 1 from target) and (
    app_private.user_is_national_admin()
    or exists(
      select 1 from target t
      where t.workflow_state in ('awaiting_national','approved','credentialed')
        and app_private.user_has_role('national_credentialing_committee_admin',null,null)
    )
    or exists(select 1 from target t where app_private.user_has_role('credentialing_manager',t.region_id))
    or exists(select 1 from target t where app_private.user_has_role('regional_administrator',t.region_id))
    or exists(select 1 from target t where app_private.user_has_role('red',t.region_id))
    or exists(
      select 1 from target t
      where t.district_id is not null
        and app_private.user_has_role('district_director',t.region_id,t.district_id)
    )
  );
$$;

revoke all on function app_private.actor_can_create_staff_role(uuid,text,uuid) from public;
revoke all on function app_private.current_staff_account_admin_context() from public;
revoke all on function app_private.server_prepare_staff_invite(uuid,text,text,text,uuid,uuid) from public;
revoke all on function app_private.current_staff_context() from public,anon;
revoke all on function app_private.user_has_role(text,uuid,uuid) from public,anon;
revoke all on function app_private.current_staff_can_view_application(uuid) from public,anon;

grant execute on function app_private.current_staff_account_admin_context() to authenticated;
grant execute on function app_private.current_staff_context() to authenticated;
grant execute on function app_private.user_has_role(text,uuid,uuid) to authenticated;
grant execute on function app_private.current_staff_can_view_application(uuid) to authenticated;
grant execute on function app_private.server_prepare_staff_invite(uuid,text,text,text,uuid,uuid) to service_role;
