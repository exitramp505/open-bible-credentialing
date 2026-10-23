-- Applicant-specific, role-scoped review reads: wrap existing queue permission
-- checks rather than exposing broad staff queues to each applicant page.
create or replace function public.current_staff_applicant_references(p_application_id uuid)
returns jsonb
language sql stable security invoker set search_path=''
as $$
  select coalesce(jsonb_agg(item), '[]'::jsonb)
  from jsonb_array_elements(public.current_staff_reference_queue()) as q(item)
  where item->>'applicationId'=p_application_id::text;
$$;
revoke all on function public.current_staff_applicant_references(uuid) from public,anon;
grant execute on function public.current_staff_applicant_references(uuid) to authenticated;

create or replace function public.current_staff_applicant_doctrine_queue(p_application_id uuid)
returns jsonb
language sql stable security invoker set search_path=''
as $$
  select coalesce(jsonb_agg(item),'[]'::jsonb)
  from jsonb_array_elements(public.current_staff_doctrine_queue()) as q(item)
  where item->>'applicationId'=p_application_id::text;
$$;
revoke all on function public.current_staff_applicant_doctrine_queue(uuid) from public,anon;
grant execute on function public.current_staff_applicant_doctrine_queue(uuid) to authenticated;

-- External training/education requirements need an actual staff verification,
-- distinct from the applicant reporting completion or uploading documents.
-- Private table: no client-side table CRUD, only authorized staff RPC access.
create table if not exists app_private.staff_external_verifications (
  application_id uuid not null references public.credential_applications(id) on delete cascade,
  requirement_key text not null check (requirement_key in
    ('pathways-intro','education','orientation','regional-orientation','uniquely-you')),
  status text not null check (status in ('verified','needs_follow_up','not_required','unverified')),
  note text not null default '',
  recorded_by uuid not null references auth.users(id),
  recorded_at timestamptz not null default now(),
  primary key (application_id,requirement_key),
  constraint external_verification_note_length check (char_length(note)<=1500)
);
alter table app_private.staff_external_verifications enable row level security;
revoke all on app_private.staff_external_verifications from public,anon,authenticated;

create or replace function app_private.current_staff_external_verifications(p_application_id uuid)
returns jsonb
language plpgsql stable security definer set search_path=''
as $$
begin
  if (select auth.uid()) is null or not app_private.current_staff_can_view_application(p_application_id) then
    raise exception 'Credentialing file not available for this staff role';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'key',v.requirement_key,'status',v.status,'note',v.note,
      'recordedAt',v.recorded_at,
      'recordedBy',coalesce(nullif(p.preferred_name,''),nullif(p.legal_name,''),u.email,'Staff'))
      order by v.recorded_at desc)
    from app_private.staff_external_verifications v
      left join public.people p on p.user_id=v.recorded_by
      left join auth.users u on u.id=v.recorded_by
    where v.application_id=p_application_id
  ),'[]'::jsonb);
end;
$$;
revoke all on function app_private.current_staff_external_verifications(uuid) from public,anon;
grant execute on function app_private.current_staff_external_verifications(uuid) to authenticated;

create or replace function public.current_staff_external_verifications(p_application_id uuid)
returns jsonb language sql stable security invoker set search_path=''
as $$select app_private.current_staff_external_verifications(p_application_id);$$;
revoke all on function public.current_staff_external_verifications(uuid) from public,anon;
grant execute on function public.current_staff_external_verifications(uuid) to authenticated;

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

  if p_requirement_key not in ('pathways-intro','education','orientation','regional-orientation','uniquely-you')
    or p_status not in ('verified','needs_follow_up','not_required','unverified')
    or char_length(coalesce(p_note,''))>1500 then
    raise exception 'Invalid verification details';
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
revoke all on function app_private.staff_record_external_verification(uuid,text,text,text) from public,anon;
grant execute on function app_private.staff_record_external_verification(uuid,text,text,text) to authenticated;

create or replace function public.staff_record_external_verification(
  p_application_id uuid,p_requirement_key text,p_status text,p_note text default '')
returns jsonb language sql security invoker set search_path=''
as $$
select app_private.staff_record_external_verification(p_application_id,p_requirement_key,p_status,p_note);
$$;
revoke all on function public.staff_record_external_verification(uuid,text,text,text) from public,anon;
grant execute on function public.staff_record_external_verification(uuid,text,text,text) to authenticated;
