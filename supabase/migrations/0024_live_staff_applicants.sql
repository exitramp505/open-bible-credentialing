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
    where