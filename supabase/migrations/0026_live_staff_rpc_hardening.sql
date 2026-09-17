alter function public.current_staff_applicant_queue() set schema app_private;
alter function public.current_staff_applicant(uuid) set schema app_private;
alter function public.staff_email_is_authorized(text) set schema app_private;
alter function public.staff_transition_intake(uuid,text,uuid,text,text) set schema app_private;
alter function public.staff_resend_application_invite(uuid) set schema app_private;

revoke execute on function app_private.current_staff_applicant_queue() from public,anon;
revoke execute on function app_private.current_staff_applicant(uuid) from public,anon;
revoke execute on function app_private.staff_email_is_authorized(text) from public;
revoke execute on function app_private.staff_transition_intake(uuid,text,uuid,text,text) from public,anon;
revoke execute on function app_private.staff_resend_application_invite(uuid) from public,anon;

grant execute on function app_private.current_staff_applicant_queue() to authenticated;
grant execute on function app_private.current_staff_applicant(uuid) to authenticated;
grant execute on function app_private.staff_email_is_authorized(text) to anon,authenticated;
grant execute on function app_private.staff_transition_intake(uuid,text,uuid,text,text) to authenticated;
grant execute on function app_private.staff_resend_application_invite(uuid) to authenticated;

create or replace function public.current_staff_applicant_queue()
returns jsonb
language sql
stable
security invoker
set search_path=''
as $$ select app_private.current_staff_applicant_queue(); $$;
revoke execute on function public.current_staff_applicant_queue() from public,anon;
grant execute on function public.current_staff_applicant_queue() to authenticated;

create or replace function public.current_staff_applicant(p_application_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path=''
as $$ select app_private.current_staff_applicant(p_application_id); $$;
revoke execute on function public.current_staff_applicant(uuid) from public,anon;
grant execute on function public.current_staff_applicant(uuid) to authenticated;

create or replace function public.staff_email_is_authorized(p_email text)
returns boolean
language sql
stable
security invoker
set search_path=''
as $$ select app_private.staff_email_is_authorized(p_email); $$;
revoke execute on function public.staff_email_is_authorized(text) from public;
grant execute on function public.staff_email_is_authorized(text) to anon,authenticated;

create or replace function public.staff_transition_intake(
  p_application_id uuid,
  p_action text,
  p_district_id uuid default null,
  p_credential_type_code text default null,
  p_note text default null
) returns jsonb
language sql
security invoker
set search_path=''
as $$
  select app_private.staff_transition_intake(p_application_id,p_action,p_district_id,p_credential_type_code,p_note);
$$;
revoke execute on function public.staff_transition_intake(uuid,text,uuid,text,text) from public,anon;
grant execute on function public.staff_transition_intake(uuid,text,uuid,text,text) to authenticated;

create or replace function public.staff_resend_application_invite(p_application_id uuid)
returns jsonb
language sql
security invoker
set search_path=''
as $$ select app_private.staff_resend_application_invite(p_application_id); $$;
revoke execute on function public.staff_resend_application_invite(uuid) from public,anon;
grant execute on function public.staff_resend_application_invite(uuid) to authenticated;