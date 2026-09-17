-- Promote George's real staff identity to system-wide master administration.
-- Development/dummy accounts remain unchanged and continue to be available in DEV mode.

insert into app_private.staff_access_grants(
  email,
  role_key,
  region_id,
  district_id,
  is_active,
  updated_at
)
values (
  'george@openbibleeast.org',
  'national_administrator',
  null,
  null,
  true,
  now()
)
on conflict(email) do update set
  role_key='national_administrator',
  region_id=null,
  district_id=null,
  is_active=true,
  updated_at=now();

-- If the real auth identity already exists when this migration runs, reconcile it immediately.
do $$
declare
  v_auth_user uuid;
  v_org uuid;
begin
  select id into v_auth_user
  from auth.users
  where lower(email)='george@openbibleeast.org'
  limit 1;

  if v_auth_user is null then
    return;
  end if;

  select id into v_org
  from public.organizations
  where code='open_bible_churches'
  limit 1;

  if v_org is null then
    raise exception 'Open Bible organization seed is missing';
  end if;

  insert into public.user_accounts(id,email,status)
  values(v_auth_user,'george@openbibleeast.org','active')
  on conflict(id) do update set
    email=excluded.email,
    status='active',
    updated_at=now();

  -- Remove narrower active assignments so the real identity has one unambiguous master role.
  update public.role_assignments
  set ends_at=current_date - 1
  where user_id=v_auth_user
    and role_key <> 'national_administrator'
    and starts_at<=current_date
    and (ends_at is null or ends_at>=current_date);

  if not exists(
    select 1
    from public.role_assignments
    where user_id=v_auth_user
      and role_key='national_administrator'
      and region_id is null
      and district_id is null
      and starts_at<=current_date
      and (ends_at is null or ends_at>=current_date)
  ) then
    insert into public.role_assignments(
      user_id,role_key,organization_id,region_id,district_id,starts_at
    )
    values(
      v_auth_user,'national_administrator',v_org,null,null,current_date
    );
  end if;
end
$$;
