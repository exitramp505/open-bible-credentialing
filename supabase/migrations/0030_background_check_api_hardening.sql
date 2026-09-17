-- Keep privileged implementations outside the exposed API schema. Public functions are
-- SECURITY INVOKER wrappers, matching the live Applicants hardening pattern.

alter function public.current_staff_region_settings() set schema app_private;
alter function public.save_staff_region_settings(uuid,text,text,text,text,text,text,text,text,text,text,text,text,boolean) set schema app_private;
alter function public.current_applicant_background_check_context() set schema app_private;
alter function public.applicant_report_background_check_complete() set schema app_private;
alter function public.current_staff_background_check(uuid) set schema app_private;
alter function public.current_staff_background_check_queue() set schema app_private;
alter function public.staff_background_check_action(uuid,text,text,text) set schema app_private;
alter function public.current_staff_background_check_status(uuid) set schema app_private;

revoke all on function app_private.current_staff_region_settings() from public,anon;
revoke all on function app_private.save_staff_region_settings(uuid,text,text,text,text,text,text,text,text,text,text,text,text,boolean) from public,anon;
revoke all on function app_private.current_applicant_background_check_context() from public,anon;
revoke all on function app_private.applicant_report_background_check_complete() from public,anon;
revoke all on function app_private.current_staff_background_check(uuid) from public,anon;
revoke all on function app_private.current_staff_background_check_queue() from public,anon;
revoke all on function app_private.staff_background_check_action(uuid,text,text,text) from public,anon;
revoke all on function app_private.current_staff_background_check_status(uuid) from public,anon;

grant execute on function app_private.current_staff_region_settings() to authenticated;
grant execute on function app_private.save_staff_region_settings(uuid,text,text,text,text,text,text,text,text,text,text,text,text,boolean) to authenticated;
grant execute on function app_private.current_applicant_background_check_context() to authenticated;
grant execute on function app_private.applicant_report_background_check_complete() to authenticated;
grant execute on function app_private.current_staff_background_check(uuid) to authenticated;
grant execute on function app_private.current_staff_background_check_queue() to authenticated;
grant execute on function app_private.staff_background_check_action(uuid,text,text,text) to authenticated;
grant execute on function app_private.current_staff_background_check_status(uuid) to authenticated;

create function public.current_staff_region_settings()
returns jsonb
language sql
stable
security invoker
set search_path=''
as $$ select app_private.current_staff_region_settings(); $$;

create function public.save_staff_region_settings(
  p_region_id uuid,p_display_name text,p_address text,p_phone text,p_email text,p_website text,
  p_background_provider_name text,p_background_provider_admin_url text,p_background_applicant_facing_name text,
  p_background_applicant_instructions text,p_background_support_text text,p_background_request_method text,
  p_background_invitation_behavior text,p_background_enabled boolean
)
returns jsonb
language sql
security invoker
set search_path=''
as $$
  select app_private.save_staff_region_settings(
    p_region_id,p_display_name,p_address,p_phone,p_email,p_website,
    p_background_provider_name,p_background_provider_admin_url,p_background_applicant_facing_name,
    p_background_applicant_instructions,p_background_support_text,p_background_request_method,
    p_background_invitation_behavior,p_background_enabled
  );
$$;

create function public.current_applicant_background_check_context()
returns jsonb
language sql
stable
security invoker
set search_path=''
as $$ select app_private.current_applicant_background_check_context(); $$;

create function public.applicant_report_background_check_complete()
returns jsonb
language sql
security invoker
set search_path=''
as $$ select app_private.applicant_report_background_check_complete(); $$;

create function public.current_staff_background_check(p_application_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path=''
as $$ select app_private.current_staff_background_check(p_application_id); $$;

create function public.current_staff_background_check_queue()
returns jsonb
language sql
stable
security invoker
set search_path=''
as $$ select app_private.current_staff_background_check_queue(); $$;

create function public.staff_background_check_action(
  p_application_id uuid,
  p_action text,
  p_note text default null,
  p_external_reference_id text default null
)
returns jsonb
language sql
security invoker
set search_path=''
as $$
  select app_private.staff_background_check_action(p_application_id,p_action,p_note,p_external_reference_id);
$$;

create function public.current_staff_background_check_status(p_application_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path=''
as $$ select app_private.current_staff_background_check_status(p_application_id); $$;

revoke execute on function public.current_staff_region_settings() from public,anon;
revoke execute on function public.save_staff_region_settings(uuid,text,text,text,text,text,text,text,text,text,text,text,text,boolean) from public,anon;
revoke execute on function public.current_applicant_background_check_context() from public,anon;
revoke execute on function public.applicant_report_background_check_complete() from public,anon;
revoke execute on function public.current_staff_background_check(uuid) from public,anon;
revoke execute on function public.current_staff_background_check_queue() from public,anon;
revoke execute on function public.staff_background_check_action(uuid,text,text,text) from public,anon;
revoke execute on function public.current_staff_background_check_status(uuid) from public,anon;

grant execute on function public.current_staff_region_settings() to authenticated;
grant execute on function public.save_staff_region_settings(uuid,text,text,text,text,text,text,text,text,text,text,text,text,boolean) to authenticated;
grant execute on function public.current_applicant_background_check_context() to authenticated;
grant execute on function public.applicant_report_background_check_complete() to authenticated;
grant execute on function public.current_staff_background_check(uuid) to authenticated;
grant execute on function public.current_staff_background_check_queue() to authenticated;
grant execute on function public.staff_background_check_action(uuid,text,text,text) to authenticated;
grant execute on function public.current_staff_background_check_status(uuid) to authenticated;

-- Safe public-intake contact lookup used by trusted server code. It returns no private
-- background-check configuration.
create or replace function public.server_public_region_contact(p_region_code text)
returns jsonb
language plpgsql
stable
security definer
set search_path=''
as $$
declare v_result jsonb;
begin
  if current_user not in ('service_role','postgres') then raise exception 'Service role required'; end if;
  select jsonb_build_object(
    'regionCode',r.code,
    'displayName',s.display_name,
    'address',s.mailing_address,
    'phone',s.phone,
    'email',s.email,
    'website',s.website
  ) into v_result
  from public.regions r
  join app_private.region_settings s on s.region_id=r.id
  where r.code=lower(trim(coalesce(p_region_code,''))) and r.is_active;
  return v_result;
end;
$$;
revoke execute on function public.server_public_region_contact(text) from public,anon,authenticated;
grant execute on function public.server_public_region_contact(text) to service_role;
