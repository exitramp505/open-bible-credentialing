-- 0087: Native Life Benefit Plan designation, intentionally National-only.
-- Applicant can read/write their own record; active global National Office staff
-- can read it. No regional staff, packets, reports or committee APIs have access.

create table if not exists app_private.life_benefit_designations (
 id uuid primary key default gen_random_uuid(),
 application_id uuid not null unique references public.credential_applications(id) on delete cascade,
 person_id uuid not null references public.people(id) on delete cascade,
 status text not null default 'draft' check(status in ('draft','submitted')),
 beneficiaries jsonb not null default '[]'::jsonb,
 signature_name text,
 submitted_at timestamptz,
 revision integer not null default 0,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index if not exists life_benefit_designations_person_idx
 on app_private.life_benefit_designations(person_id);

alter table app_private.life_benefit_designations enable row level security;
revoke all on app_private.life_benefit_designations from public,anon,authenticated;
grant select,insert,update on app_private.life_benefit_designations to service_role;

create or replace function app_private.life_benefit_person_json(p_application_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_actor uuid:=(select auth.uid());v_person public.people%rowtype;
 v_form app_private.life_benefit_designations%rowtype;
begin
 if v_actor is null then raise exception 'Sign in required'; end if;
 select p.* into v_person from public.people p
 join public.credential_applications a on a.person_id=p.id
 where a.id=p_application_id and p.user_id=v_actor;
 if v_person.id is null then raise exception 'Not authorized for this beneficiary record'; end if;
 select * into v_form from app_private.life_benefit_designations where application_id=p_application_id;
 return jsonb_build_object(
  'applicationId',p_application_id,
  'applicantName',coalesce(nullif(v_person.legal_name,''),nullif(v_person.preferred_name,''),'Applicant'),
  'applicantEmail',v_person.email,
  'status',coalesce(v_form.status,'not_started'),
  'beneficiaries',coalesce(v_form.beneficiaries,'[]'::jsonb),
  'signatureName',v_form.signature_name,'submittedAt',v_form.submitted_at,
  'revision',coalesce(v_form.revision,0)
 );
end; $$;

create or replace function app_private.current_applicant_life_benefit()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_app uuid;v_actor uuid:=(select auth.uid());
begin
 if v_actor is null then raise exception 'Sign in required'; end if;
 select a.id into v_app from public.credential_applications a
 join public.people p on p.id=a.person_id
 where p.user_id=v_actor and a.workflow_state not in ('withdrawn','declined','archived')
 order by a.created_at desc limit 1;
 if v_app is null then return null; end if;
 return app_private.life_benefit_person_json(v_app);
end; $$;

create or replace function app_private.save_applicant_life_benefit(
 p_beneficiaries jsonb,p_signature_name text,p_submit boolean default false
) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_actor uuid:=(select auth.uid());
 v_app public.credential_applications%rowtype;
 v_row jsonb;v_priority text;v_name text;v_type text;v_address text;
 v_count int;v_primary int;v_form app_private.life_benefit_designations%rowtype;
begin
 if v_actor is null then raise exception 'Sign in required'; end if;
 select a.* into v_app from public.credential_applications a
 join public.people p on p.id=a.person_id
 where p.user_id=v_actor and a.workflow_state not in ('withdrawn','declined','archived')
 order by a.created_at desc limit 1;
 if v_app.id is null then raise exception 'Active credentialing file unavailable'; end if;
 if jsonb_typeof(p_beneficiaries)<>'array' or octet_length(p_beneficiaries::text)>12000 then
  raise exception 'Invalid beneficiary designation'; end if;
 v_count:=jsonb_array_length(p_beneficiaries);
 if v_count>6 then raise exception 'No more than six beneficiaries are supported'; end if;
 v_primary:=0;
 for v_row in select value from jsonb_array_elements(p_beneficiaries) loop
  if jsonb_typeof(v_row)<>'object' then raise exception 'Invalid beneficiary details'; end if;
  v_priority:=v_row->>'priority';v_name:=trim(coalesce(v_row->>'name',''));
  v_type:=v_row->>'type';v_address:=trim(coalesce(v_row->>'address',''));
  if v_priority not in ('primary','secondary') or v_type not in ('person','organization')
   or length(v_name)>200 or length(v_address)>500 or
   length(coalesce(v_row->>'taxId',''))>25 then
   raise exception 'Invalid beneficiary fields'; end if;
  if v_priority='primary' then v_primary:=v_primary+1;end if;
  if p_submit and (v_name='' or v_address='') then
   raise exception 'Name and mailing address are required for each beneficiary'; end if;
 end loop;
 if p_submit and (v_primary=0 or nullif(trim(coalesce(p_signature_name,'')),'') is null)
 then raise exception 'Add a primary beneficiary and sign before submitting'; end if;
 if length(coalesce(p_signature_name,''))>200 then raise exception 'Signature is too long'; end if;

 insert into app_private.life_benefit_designations(
  application_id,person_id,status,beneficiaries,signature_name,
  submitted_at,revision,updated_at
 ) values(
  v_app.id,v_app.person_id,case when p_submit then 'submitted' else 'draft' end,
  p_beneficiaries,nullif(trim(coalesce(p_signature_name,'')),''),
  case when p_submit then now() else null end,
  case when p_submit then 1 else 0 end,now()
 )
 on conflict(application_id) do update set
  status=case when app_private.life_benefit_designations.status='submitted' or p_submit
      then 'submitted' else 'draft' end,
  beneficiaries=excluded.beneficiaries,
  signature_name=excluded.signature_name,
  submitted_at=case when p_submit then now() else app_private.life_benefit_designations.submitted_at end,
  revision=app_private.life_benefit_designations.revision + case when p_submit then 1 else 0 end,
  updated_at=now()
 returning * into v_form;

 if p_submit then
  insert into public.audit_events(person_id,application_id,actor_user_id,action,details)
  values(v_app.person_id,v_app.id,v_actor,'national_life_benefit_designation_submitted',
    jsonb_build_object('revision',v_form.revision));
 end if;
 return app_private.life_benefit_person_json(v_app.id);
end; $$;

create or replace function app_private.current_national_life_benefit(p_application_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_form app_private.life_benefit_designations%rowtype;
 v_app public.credential_applications%rowtype;v_person public.people%rowtype;
begin
 if not app_private.national_private_forms_access() then
  raise exception 'National Office access required'; end if;
 select * into v_app from public.credential_applications where id=p_application_id;
 if v_app.id is null then raise exception 'Applicant not found'; end if;
 select * into v_person from public.people where id=v_app.person_id;
 select * into v_form from app_private.life_benefit_designations where application_id=p_application_id;
 return jsonb_build_object(
  'applicationId',p_application_id,
  'applicantName',coalesce(nullif(v_person.legal_name,''),nullif(v_person.preferred_name,''),'Applicant'),
  'applicantEmail',v_person.email,
  'status',coalesce(v_form.status,'not_started'),
  'beneficiaries',coalesce(v_form.beneficiaries,'[]'::jsonb),
  'signatureName',v_form.signature_name,'submittedAt',v_form.submitted_at,
  'revision',coalesce(v_form.revision,0)
 );
end; $$;

create or replace function public.current_applicant_life_benefit()
returns jsonb language sql stable security invoker set search_path='' as $$
 select app_private.current_applicant_life_benefit(); $$;
create or replace function public.save_applicant_life_benefit(
 p_beneficiaries jsonb,p_signature_name text,p_submit boolean default false
) returns jsonb language sql security invoker set search_path='' as $$
 select app_private.save_applicant_life_benefit(p_beneficiaries,p_signature_name,p_submit); $$;
create or replace function public.current_national_life_benefit(p_application_id uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
 select app_private.current_national_life_benefit(p_application_id); $$;

revoke all on function app_private.life_benefit_person_json(uuid) from public,anon,authenticated;
revoke all on function app_private.current_applicant_life_benefit() from public,anon;
revoke all on function app_private.save_applicant_life_benefit(jsonb,text,boolean) from public,anon;
revoke all on function app_private.current_national_life_benefit(uuid) from public,anon;
grant execute on function app_private.current_applicant_life_benefit() to authenticated;
grant execute on function app_private.save_applicant_life_benefit(jsonb,text,boolean) to authenticated;
grant execute on function app_private.current_national_life_benefit(uuid) to authenticated;
-- Nested helper is called by authenticated wrappers with security-definer context.
grant execute on function app_private.life_benefit_person_json(uuid) to authenticated;

revoke all on function public.current_applicant_life_benefit() from public,anon;
revoke all on function public.save_applicant_life_benefit(jsonb,text,boolean) from public,anon;
revoke all on function public.current_national_life_benefit(uuid) from public,anon;
grant execute on function public.current_applicant_life_benefit() to authenticated;
grant execute on function public.save_applicant_life_benefit(jsonb,text,boolean) to authenticated;
grant execute on function public.current_national_life_benefit(uuid) to authenticated;
