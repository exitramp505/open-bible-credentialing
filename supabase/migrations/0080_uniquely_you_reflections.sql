-- Uniquely You full-report reflection, stored privately and separate from staff verification.
-- The report PDF remains in the existing private credentialing-uploads bucket.
create table if not exists app_private.uniquely_you_reflections (
  application_id uuid primary key references public.credential_applications(id) on delete cascade,
  disc_expected text not null default '' check (char_length(disc_expected) <= 80),
  disc_self text not null default '' check (char_length(disc_self) <= 80),
  primary_gifts text not null default '' check (char_length(primary_gifts) <= 600),
  learned text not null default '' check (char_length(learned) <= 3000),
  status text not null default 'draft' check (status in ('draft','submitted')),
  updated_at timestamptz not null default now(),
  submitted_at timestamptz
);
alter table app_private.uniquely_you_reflections enable row level security;
revoke all on app_private.uniquely_you_reflections from public,anon,authenticated;
grant all on app_private.uniquely_you_reflections to service_role;

-- Never take an application id from an applicant-side request.
create or replace function app_private.current_uniquely_you_application()
returns uuid language plpgsql stable security definer set search_path=''
as $$
declare v_application_id uuid;
begin
  if (select auth.uid()) is null then raise exception 'Sign in to continue'; end if;
  v_application_id := app_private.current_applicant_pathway_application();
  if v_application_id is null or not exists (
    select 1 from public.credential_applications a
    join public.pathway_sections ps on ps.pathway_version_id=a.pathway_version_id
    join public.pathway_steps st on st.pathway_section_id=ps.id
    where a.id=v_application_id and ps.section_key='information_forms'
      and st.step_key='uniquely_you'
      and ps.is_enabled and st.is_enabled
      and ps.archived_at is null and st.archived_at is null
      and st.owner_kind in ('applicant','shared')
  ) then raise exception 'Uniquely You is not available for this account'; end if;
  return v_application_id;
end;
$$;
revoke all on function app_private.current_uniquely_you_application() from public,anon,authenticated;

create or replace function public.current_applicant_uniquely_you()
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare v_application_id uuid;
begin
  v_application_id:=app_private.current_uniquely_you_application();
  return coalesce((
    select jsonb_build_object(
      'discExpected',r.disc_expected,'discSelf',r.disc_self,
      'primaryGifts',r.primary_gifts,'learned',r.learned,
      'status',r.status,'updatedAt',r.updated_at,'submittedAt',r.submitted_at
    )
    from app_private.uniquely_you_reflections r where r.application_id=v_application_id
  ),jsonb_build_object(
    'discExpected','','discSelf','','primaryGifts','','learned','',
    'status','draft','updatedAt',null,'submittedAt',null
  ));
end;
$$;
revoke all on function public.current_applicant_uniquely_you() from public,anon,authenticated;
grant execute on function public.current_applicant_uniquely_you() to authenticated,service_role;

create or replace function public.save_applicant_uniquely_you_draft(
  p_disc_expected text,p_disc_self text,p_primary_gifts text,p_learned text
)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_application_id uuid;
begin
  v_application_id:=app_private.current_uniquely_you_application();
  if char_length(coalesce(p_disc_expected,''))>80
    or char_length(coalesce(p_disc_self,''))>80
    or char_length(coalesce(p_primary_gifts,''))>600
    or char_length(coalesce(p_learned,''))>3000
  then raise exception 'One or more responses are too long'; end if;

  insert into app_private.uniquely_you_reflections as existing
    (application_id,disc_expected,disc_self,primary_gifts,learned,status,updated_at)
  values(v_application_id,coalesce(p_disc_expected,''),coalesce(p_disc_self,''),
    coalesce(p_primary_gifts,''),coalesce(p_learned,''),'draft',now())
  on conflict(application_id) do update set
    disc_expected=excluded.disc_expected,disc_self=excluded.disc_self,
    primary_gifts=excluded.primary_gifts,learned=excluded.learned,updated_at=now()
  where existing.status='draft';
  if not found then raise exception 'These answers have already been submitted'; end if;
  return jsonb_build_object('saved',true);
end;
$$;
revoke all on function public.save_applicant_uniquely_you_draft(text,text,text,text) from public,anon,authenticated;
grant execute on function public.save_applicant_uniquely_you_draft(text,text,text,text) to authenticated,service_role;

create or replace function public.submit_applicant_uniquely_you(
  p_disc_expected text,p_disc_self text,p_primary_gifts text,p_learned text
)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare
  v_application_id uuid;
  v_actor uuid := (select auth.uid());
  v_person_id uuid;
  v_expected text := regexp_replace(upper(coalesce(p_disc_expected,'')),'[^DISC]','','g');
  v_self text := regexp_replace(upper(coalesce(p_disc_self,'')),'[^DISC]','','g');
  v_gifts text := trim(coalesce(p_primary_gifts,''));
  v_learned text := trim(coalesce(p_learned,''));
  v_expected_formatted text;
  v_self_formatted text;
begin
  v_application_id:=app_private.current_uniquely_you_application();
  if char_length(v_expected)<>4 or position('D' in v_expected)=0 or position('I' in v_expected)=0
    or position('S' in v_expected)=0 or position('C' in v_expected)=0
    or char_length(v_self)<>4 or position('D' in v_self)=0 or position('I' in v_self)=0
    or position('S' in v_self)=0 or position('C' in v_self)=0
  then raise exception 'Enter all four DISC letters in order from highest to lowest'; end if;
  if char_length(v_gifts)<4 or char_length(v_gifts)>600
    or char_length(v_learned)<10 or char_length(v_learned)>3000
  then raise exception 'Answer the spiritual gifts and personal reflection questions'; end if;

  select a.person_id into v_person_id
  from public.credential_applications a
  join public.people p on p.id=a.person_id and p.user_id=v_actor
  where a.id=v_application_id;
  if v_person_id is null then raise exception 'Credentialing file not available'; end if;

  -- Do not mark the reflection as submitted until the private full-report PDF exists.
  if not exists (
    select 1 from storage.objects o
    where o.bucket_id='credentialing-uploads'
      and o.name=v_actor::text||'/'||v_person_id::text||'/'||v_application_id::text||'/uniquely_you__full-report.pdf'
  ) then raise exception 'Upload your Full Report PDF before submitting the reflection'; end if;

  v_expected_formatted:=substr(v_expected,1,1)||', '||substr(v_expected,2,1)||
    ', '||substr(v_expected,3,1)||', '||substr(v_expected,4,1);
  v_self_formatted:=substr(v_self,1,1)||', '||substr(v_self,2,1)||
    ', '||substr(v_self,3,1)||', '||substr(v_self,4,1);
  insert into app_private.uniquely_you_reflections as existing
    (application_id,disc_expected,disc_self,primary_gifts,learned,status,submitted_at,updated_at)
  values(v_application_id,v_expected_formatted,v_self_formatted,v_gifts,v_learned,'submitted',now(),now())
  on conflict(application_id) do update set
    disc_expected=excluded.disc_expected,disc_self=excluded.disc_self,
    primary_gifts=excluded.primary_gifts,learned=excluded.learned,
    status='submitted',submitted_at=now(),updated_at=now()
  where existing.status='draft';
  if not found then raise exception 'These answers have already been submitted'; end if;

  -- Submission is receipt of evidence, not staff verification.
  return jsonb_build_object(
    'status','submitted','discExpected',v_expected_formatted,'discSelf',v_self_formatted,
    'primaryGifts',v_gifts,'learned',v_learned
  );
end;
$$;
revoke all on function public.submit_applicant_uniquely_you(text,text,text,text) from public,anon,authenticated;
grant execute on function public.submit_applicant_uniquely_you(text,text,text,text) to authenticated,service_role;

-- Only staff authorized to open this credentialing file may read submitted answers.
-- Drafts are intentionally not visible to staff.
create or replace function public.current_staff_uniquely_you(p_application_id uuid)
returns jsonb language plpgsql stable security definer set search_path=''
as $$
begin
  if (select auth.uid()) is null or not app_private.current_staff_can_view_application(p_application_id)
  then raise exception 'Not authorized to view this credentialing file'; end if;
  return coalesce((
    select jsonb_build_object(
      'status','submitted','discExpected',r.disc_expected,'discSelf',r.disc_self,
      'primaryGifts',r.primary_gifts,'learned',r.learned,'submittedAt',r.submitted_at
    )
    from app_private.uniquely_you_reflections r
    where r.application_id=p_application_id and r.status='submitted'
  ),'{"status":"not_submitted"}'::jsonb);
end;
$$;
revoke all on function public.current_staff_uniquely_you(uuid) from public,anon,authenticated;
grant execute on function public.current_staff_uniquely_you(uuid) to authenticated,service_role;
