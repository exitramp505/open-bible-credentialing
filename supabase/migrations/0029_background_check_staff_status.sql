-- Safe status-only access for staff who may view an applicant but must not see reports.

create or replace function public.current_staff_background_check_status(p_application_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path=''
as $$
declare v_status text;
begin
  if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
  if not app_private.current_staff_can_view_application(p_application_id) then
    raise exception 'Not authorized for this applicant';
  end if;

  select case c.status
    when 'follow_up_required' then 'under_review'
    when 'report_received' then 'under_review'
    else c.status
  end into v_status
  from app_private.background_check_cases c
  where c.application_id=p_application_id and c.is_current
  order by c.created_at desc
  limit 1;

  return jsonb_build_object(
    'applicationId',p_application_id,
    'status',coalesce(v_status,'not_requested'),
    'complete',coalesce(v_status='complete',false)
  );
end;
$$;
revoke execute on function public.current_staff_background_check_status(uuid) from public,anon;
grant execute on function public.current_staff_background_check_status(uuid) to authenticated;

-- Report registration is server-only and cannot reopen a completed or cancelled case.
create or replace function public.server_register_background_check_report(
  p_case_id uuid,
  p_storage_path text,
  p_filename text,
  p_mime_type text,
  p_byte_size bigint,
  p_actor_user_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare v_case app_private.background_check_cases%rowtype;
begin
  if current_user not in ('service_role','postgres') then raise exception 'Service role required'; end if;
  select * into v_case from app_private.background_check_cases where id=p_case_id and is_current for update;
  if v_case.id is null then raise exception 'Background check case not found'; end if;
  if v_case.status not in ('requested','applicant_reported_complete','report_received','follow_up_required') then
    raise exception 'This background check case is not accepting reports';
  end if;
  if not app_private.background_actor_can_manage(p_actor_user_id,v_case.region_id) then
    raise exception 'Actor is not authorized for this report';
  end if;
  update app_private.background_check_reports set is_current=false where case_id=p_case_id and is_current;
  insert into app_private.background_check_reports(case_id,application_id,storage_path,filename,mime_type,byte_size,uploaded_by)
  values(p_case_id,v_case.application_id,p_storage_path,p_filename,p_mime_type,p_byte_size,p_actor_user_id);
  update app_private.background_check_cases
    set status='report_received',report_received_at=now(),report_received_by=p_actor_user_id,follow_up_note=null,updated_at=now()
    where id=p_case_id;
  insert into app_private.background_check_events(case_id,application_id,actor_user_id,event_type,details)
  values(p_case_id,v_case.application_id,p_actor_user_id,'report_uploaded',jsonb_build_object('filename',p_filename));
  return jsonb_build_object('applicationId',v_case.application_id,'caseId',p_case_id,'status','report_received');
end;
$$;
revoke execute on function public.server_register_background_check_report(uuid,text,text,text,bigint,uuid) from public,anon,authenticated;
grant execute on function public.server_register_background_check_report(uuid,text,text,text,bigint,uuid) to service_role;
