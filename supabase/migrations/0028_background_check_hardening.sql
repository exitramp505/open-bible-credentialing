-- Follow-up hardening for the background-check workflow.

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
    update app_private.background_check_cases
      set status='applicant_reported_complete',applicant_reported_complete_at=now(),updated_at=now()
      where id=v_case.id;
    insert into app_private.background_check_events(case_id,application_id,actor_user_id,event_type,details)
      values(v_case.id,v_case.application_id,null,'applicant_reported_complete',jsonb_build_object('actor','applicant'));
  elsif v_case.status not in ('applicant_reported_complete','report_received','complete','follow_up_required') then
    raise exception 'This background check cannot be marked complete from its current status';
  end if;
  return public.current_applicant_background_check_context();
end;
$$;
revoke execute on function public.applicant_report_background_check_complete() from public,anon;
grant execute on function public.applicant_report_background_check_complete() to authenticated;

create or replace function public.server_background_check_case_context(p_case_id uuid,p_actor_user_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_case app_private.background_check_cases%rowtype;
begin
  if current_user not in ('service_role','postgres') then raise exception 'Service role required'; end if;
  select * into v_case from app_private.background_check_cases where id=p_case_id and is_current;
  if v_case.id is null then raise exception 'Background check case not found'; end if;
  if not app_private.background_actor_can_manage(p_actor_user_id,v_case.region_id) then raise exception 'Actor is not authorized for this background check'; end if;
  return jsonb_build_object('caseId',v_case.id,'applicationId',v_case.application_id,'regionId',v_case.region_id,'status',v_case.status);
end;
$$;
revoke execute on function public.server_background_check_case_context(uuid,uuid) from public,anon,authenticated;
grant execute on function public.server_background_check_case_context(uuid,uuid) to service_role;

-- Prevent direct browser access to the restricted bucket. Report access is issued by trusted server code only.
drop policy if exists "background_reports_staff_read" on storage.objects;
drop policy if exists "background_reports_staff_insert" on storage.objects;
