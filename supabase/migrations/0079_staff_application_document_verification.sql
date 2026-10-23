-- Let staff explicitly review submitted forms and standard uploads.
-- Does not change, approve, or remove any existing applicant submissions.
alter table app_private.staff_external_verifications
  drop constraint if exists staff_external_verifications_requirement_key_check;
alter table app_private.staff_external_verifications
  add constraint staff_external_verifications_requirement_key_check
  check(requirement_key in ('pathways-intro','education','orientation','regional-orientation','uniquely-you','application','uploads'));

create or replace function app_private.staff_record_external_verification(
  p_application_id uuid,p_requirement_key text,p_status text,p_note text default '')
returns jsonb
language plpgsql security definer set search_path=''
as $$
declare
  v_actor uuid:=(select auth.uid());
  v_region uuid;
  v_district uuid;
  v_person uuid;
  v_now timestamptz:=now();
begin
  if v_actor is null then raise exception 'Sign in to continue'; end if;
  select a.person_id,coalesce(a.region_id,a.suggested_region_id),
    coalesce(a.district_id,a.suggested_district_id)
    into v_person,v_region,v_district
  from public.credential_applications a where a.id=p_application_id;

  if v_person is null or not app_private.current_staff_can_view_application(p_application_id) or not (
    app_private.user_is_national_admin()
    or app_private.user_has_role('credentialing_manager',v_region)
    or app_private.user_has_role('regional_administrator',v_region)
    or app_private.user_has_role('red',v_region)
    or (v_district is not null and app_private.user_has_role('district_director',v_region,v_district))
  ) then raise exception 'Not authorized to verify this requirement'; end if;

  if p_requirement_key not in ('pathways-intro','education','orientation','regional-orientation','uniquely-you','application','uploads')
    or p_status not in ('verified','needs_follow_up','not_required','unverified')
    or char_length(coalesce(p_note,''))>1500 then
    raise exception 'Invalid verification details';
  end if;

  -- Receipt and verification are distinct: a staff member may only verify
  -- a submitted application and a complete set of standard uploads.
  if p_status='verified' and p_requirement_key='application' and not exists(
    select 1 from public.form_submissions f
    join public.form_templates t on t.id=f.form_template_id
    where f.application_id=p_application_id
      and t.form_key='ministerial_credentials_application'
      and f.status='submitted'
  ) then
    raise exception 'The applicant must submit the application before staff can verify it';
  end if;

  if p_status='verified' and p_requirement_key='uploads' and (
    select count(distinct split_part(split_part(o.name,'/',4),'__',1))
    from storage.objects o
    join public.people p on p.id=v_person
    where o.bucket_id='credentialing-uploads'
      and p.user_id is not null
      and o.name like p.user_id::text||'/'||p.id::text||'/'||p_application_id::text||'/%'
      and split_part(split_part(o.name,'/',4),'__',1) in ('photo','resume','transcripts')
  )<3 then
    raise exception 'Upload all three standard documents before verifying';
  end if;

  insert into app_private.staff_external_verifications
    (application_id,requirement_key,status,note,recorded_by,recorded_at)
  values (p_application_id,p_requirement_key,p_status,coalesce(p_note,''),v_actor,v_now)
  on conflict(application_id,requirement_key) do update set
    status=excluded.status,note=excluded.note,recorded_by=excluded.recorded_by,
    recorded_at=excluded.recorded_at;

  insert into public.audit_events(person_id,application_id,actor_user_id,action,details)
  values(v_person,p_application_id,v_actor,'external_requirement_verified',
    jsonb_build_object('requirement',p_requirement_key,'status',p_status));
  return jsonb_build_object('key',p_requirement_key,'status',p_status,
    'note',coalesce(p_note,''),'recordedAt',v_now);
end;
$$;
