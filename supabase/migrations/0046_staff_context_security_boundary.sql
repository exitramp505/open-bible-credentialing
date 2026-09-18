-- Restore live staff context through a private SECURITY DEFINER boundary.
-- The public RPC remains authenticated-only and SECURITY INVOKER.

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
        'national_administrator','credentialing_manager','red','regional_administrator',
        'district_director','interview_coordinator','doctrinal_reviewer','advocate'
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

revoke all on function app_private.current_staff_context() from public,anon;
grant execute on function app_private.current_staff_context() to authenticated,service_role;

create or replace function public.current_staff_context()
returns jsonb
language sql
stable
security invoker
set search_path=''
as $$ select app_private.current_staff_context(); $$;

revoke all on function public.current_staff_context() from public,anon;
grant execute on function public.current_staff_context() to authenticated;
