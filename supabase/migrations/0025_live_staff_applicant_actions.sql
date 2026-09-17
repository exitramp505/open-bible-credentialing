create or replace function public.staff_email_is_authorized(p_email text)
returns boolean
language sql
stable
security definer
set search_path=''
as $$
  select exists (
    select 1 from app_private.staff_access_grants g
    where g.email=lower(trim(coalesce(p_email,''))) and g.is_active
  );
$$;
revoke execute on function public.staff_email_is_authorized(text) from public;
grant execute on function public.staff_email_is_authorized(text) to anon, authenticated;

create or replace function public.staff_transition_intake(
  p_application_id uuid,
  p_action text,
  p_district_id uuid default null,
  p_credential_type_code text default null,
  p_note text default null
) returns jsonb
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
  if not exists(select 1 from public.user_accounts ua where ua.id=v_actor and ua.status='active') then
    raise exception 'Active staff account required';
  end if;

  select * into v_app from public.credential_applications where id=p_application_id for update;
  if v_app.id is null then raise exception 'Applicant not found'; end if;
  v_region:=coalesce(v_app.region_id,v_app.suggested_region_id);
  if not app_private.current_staff_can_view_application(p_application_id) then
    raise exception 'Not authorized for this applicant';
  end if;

  if p_action in ('confirm_routing_to_district','confirm_routing_with_exception','cm_decline_intake') then
    v_authorized:=app_private.user_is_national_admin() or app_private.user_has_role('credentialing_manager',v_region);
    if v_app.workflow_state<>'awaiting_routing' then raise exception 'This applicant is not awaiting routing'; end if;
  elsif p_action in ('dd_approve_intake','dd_decline_intake') then
    v_authorized:=app_private.user_is_national_admin()
      or app_private.user_has_role('credentialing_manager',v_region)
      or (coalesce(v_app.district_id,v_app.suggested_district_id) is not null
        and app_private.user_has_role('district_director',v_region,coalesce(v_app.district_id,v_app.suggested_district_id)));
    if v_app.workflow_state<>'awaiting_district_review' then raise exception 'This applicant is not awaiting District Director review'; end if;
  elsif p_action in ('red_approve_intake','red_decline_intake') then
    v_authorized:=app_private.user_is_national_admin()
      or app_private.user_has_role('credentialing_manager',v_region)
      or app_private.user_has_role('red',v_region);
    if v_app.workflow_state not in ('awaiting_red_review','red_exception_review') then raise exception 'This applicant is not awaiting RED review'; end if;
  else
    raise exception 'Unsupported intake action';
  end if;
  if not v_authorized then raise exception 'Your role cannot perform this action'; end if;

  if p_action in ('confirm_routing_to_district','confirm_routing_with_exception') then
    if p_district_id is null or not exists(
      select 1 from public.districts dx
      where dx.id=p_district_id and dx.region_id=v_region and dx.is_active
    ) then raise exception 'Choose an active district in this region'; end if;

    update public.review_assignments
      set status='completed',completed_at=now()
      where application_id=p_application_id and status='pending' and kind in ('district_review','red_review');

    update public.credential_applications
      set region_id=v_region,
          district_id=p_district_id,
          suggested_district_id=coalesce(suggested_district_id,p_district_id),
          workflow_state=case when p_action='confirm_routing_to_district' then 'awaiting_district_review' else 'red_exception_review' end,
          updated_at=now()
      where id=p_application_id;

    if p_action='confirm_routing_to_district' then
      select ra.user_id into v_assignee
      from public.role_assignments ra
      where ra.role_key='district_director' and ra.region_id=v_region and ra.district_id=p_district_id
        and ra.starts_at<=current_date and (ra.ends_at is null or ra.ends_at>=current_date)
      order by ra.created_at limit 1;
      insert into public.review_assignments(application_id,kind,assignee_user_id,status)
      values(p_application_id,'district_review',v_assignee,'pending');
      v_new_state:='awaiting_district_review';
    else
      select ra.user_id into v_assignee
      from public.role_assignments ra
      where ra.role_key='red' and ra.region_id=v_region
        and ra.starts_at<=current_date and (ra.ends_at is null or ra.ends_at>=current_date)
      order by ra.created_at limit 1;
      insert into public.review_assignments(application_id,kind,assignee_user_id,status)
      values(p_application_id,'red_review',v_assignee,'pending');
      v_new_state:='red_exception_review';
    end if;

  elsif p_action='cm_decline_intake' then
    if nullif(trim(coalesce(p_note,'')),'') is null then raise exception 'Add a note explaining the decline'; end if;
    update public.credential_applications set workflow_state='declined',updated_at=now() where id=p_application_id;
    v_new_state:='declined';

  elsif p_action='dd_approve_intake' then
    update public.credential_applications set workflow_state='awaiting_red_review',updated_at=now() where id=p_application_id;
    update public.review_assignments set status='completed',completed_at=now()
      where application_id=p_application_id and kind='district_review' and status='pending';
    select ra.user_id into v_assignee
    from public.role_assignments ra
    where ra.role_key='red' and ra.region_id=v_region
      and ra.starts_at<=current_date and (ra.ends_at is null or ra.ends_at>=current_date)
    order by ra.created_at limit 1;
    insert into public.review_assignments(application_id,kind,assignee_user_id,status)
    values(p_application_id,'red_review',v_assignee,'pending');
    v_new_state:='awaiting_red_review';

  elsif p_action='dd_decline_intake' then
    if nullif(trim(coalesce(p_note,'')),'') is null then raise exception 'Add a note explaining the decline'; end if;
    update public.credential_applications set workflow_state='declined',updated_at=now() where id=p_application_id;
    update public.review_assignments set status='completed',completed_at=now()
      where application_id=p_application_id and kind='district_review' and status='pending';
    v_new_state:='declined';

  elsif p_action='red_approve_intake' then
    select id into v_credential_type_id
    from public.credential_types
    where code=nullif(trim(p_credential_type_code),'') and is_active;
    if v_credential_type_id is null then raise exception 'Choose an active credential type'; end if;

    select lower(trim(p.email)) into v_invite_email from public.people p where p.id=v_app.person_id;
    if nullif(v_invite_email,'') is null then raise exception 'Applicant email is required before approval'; end if;

    v_invite_token:=encode(extensions.gen_random_bytes(32),'hex');
    v_invite_hash:=encode(extensions.digest(convert_to(v_invite_token,'UTF8'),'sha256'),'hex');
    v_invite_expires:=now()+interval '14 days';

    update public.application_invites set consumed_at=now()
      where application_id=p_application_id and consumed_at is null;
    insert into public.application_invites(application_id,email,token_hash,expires_at)
    values(p_application_id,v_invite_email,v_invite_hash,v_invite_expires);

    update public.credential_applications
      set credential_type_id=v_credential_type_id,workflow_state='invited',invited_at=now(),updated_at=now()
      where id=p_application_id;
    update public.review_assignments set status='completed',completed_at=now()
      where application_id=p_application_id and kind='red_review' and status='pending';
    v_new_state:='invited';

  elsif p_action='red_decline_intake' then
    if nullif(trim(coalesce(p_note,'')),'') is null then raise exception 'Add a note explaining the decline'; end if;
    update public.credential_applications set workflow_state='declined',updated_at=now() where id=p_application_id;
    update public.review_assignments set status='completed',completed_at=now()
      where application_id=p_application_id and kind='red_review' and status='pending';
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
  if not exists(select 1 from public.user_accounts ua where ua.id=v_actor and ua.status='active') then
    raise exception 'Active staff account required';
  end if;
  select * into v_app from public.credential_applications where id=p_application_id for update;
  if v_app.id is null or v_app.workflow_state<>'invited' then raise exception 'This applicant is not waiting on an invite'; end if;
  v_region:=coalesce(v_app.region_id,v_app.suggested_region_id);
  if not (
    app_private.user_is_national_admin()
    or app_private.user_has_role('credentialing_manager',v_region)
    or app_private.user_has_role('red',v_region)
  ) then raise exception 'Not authorized to resend this invite'; end if;

  select lower(trim(email)) into v_email from public.people where id=v_app.person_id;
  if nullif(v_email,'') is null then raise exception 'Applicant email is required'; end if;
  v_token:=encode(extensions.gen_random_bytes(32),'hex');
  v_hash:=encode(extensions.digest(convert_to(v_token,'UTF8'),'sha256'),'hex');
  v_expires:=now()+interval '14 days';

  update public.application_invites set consumed_at=now()
    where application_id=p_application_id and consumed_at is null;
  insert into public.application_invites(application_id,email,token_hash,expires_at)
  values(p_application_id,v_email,v_hash,v_expires);
  update public.credential_applications set invited_at=now(),updated_at=now() where id=p_application_id;
  insert into public.audit_events(person_id,application_id,actor_user_id,action,details)
  values(v_app.person_id,p_application_id,v_actor,'resend_invite',jsonb_build_object('email',v_email));

  return jsonb_build_object('applicationId',p_application_id,'inviteToken',v_token,'inviteEmail',v_email,'expiresAt',v_expires);
end;
$$;
revoke execute on function public.staff_resend_application_invite(uuid) from public,anon;
grant execute on function public.staff_resend_application_invite(uuid) to authenticated;