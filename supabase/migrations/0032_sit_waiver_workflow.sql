-- Native Secular Income Tithe (SIT) waiver workflow for new credential applicants.
-- Mirrors Jotform 6.0 eligibility, preserves RED approval as a regional step,
-- and intentionally leaves final National / Administrative Committee approval distinct.

create table if not exists app_private.sit_waiver_cases (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null unique references public.credential_applications(id) on delete cascade,
  person_id uuid not null references public.people(id) on delete cascade,
  region_id uuid references public.regions(id),
  status text not null default 'not_started' check (status in (
    'not_started','draft','not_applicable','submitted','national_pending',
    'red_not_approved','national_approved','national_not_approved'
  )),
  screening jsonb not null default '{}'::jsonb,
  answers jsonb not null default '{}'::jsonb,
  submitted_at timestamptz,
  red_decision text check (red_decision in ('approved','not_approved')),
  red_decided_at timestamptz,
  red_decided_by uuid references public.user_accounts(id),
  red_note text,
  national_decision text check (national_decision in ('approved','not_approved')),
  national_decided_at timestamptz,
  national_decided_by uuid references public.user_accounts(id),
  national_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists sit_waiver_cases_region_idx on app_private.sit_waiver_cases(region_id);
create index if not exists sit_waiver_cases_red_decided_by_idx on app_private.sit_waiver_cases(red_decided_by);
create index if not exists sit_waiver_cases_national_decided_by_idx on app_private.sit_waiver_cases(national_decided_by);

create or replace function app_private.sit_screening_qualifies(p_screening jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(p_screening->'hasSecularIncome' = 'true'::jsonb,false)
     and coalesce(p_screening->'ministryOtherThanLeadPastor' = 'true'::jsonb,false)
     and coalesce(p_screening->'attendsAffiliatedOpenBibleChurch' = 'true'::jsonb,false);
$$;

create or replace function app_private.current_applicant_sit_waiver_context()
returns jsonb
language plpgsql
stable security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_app public.credential_applications%rowtype;
  v_person public.people%rowtype;
  v_case app_private.sit_waiver_cases%rowtype;
begin
  if v_user is null then raise exception 'Authentication required'; end if;

  select a.* into v_app
  from public.credential_applications a
  join public.people p on p.id=a.person_id
  where p.user_id=v_user and a.workflow_state not in ('withdrawn','declined','archived')
  order by a.created_at desc limit 1;
  if v_app.id is null then return null; end if;
  select * into v_person from public.people where id=v_app.person_id;
  select * into v_case from app_private.sit_waiver_cases where application_id=v_app.id;

  if v_case.id is null then
    return jsonb_build_object(
      'applicationId',v_app.id,'status','not_started','qualifies',false,
      'screening','{}'::jsonb,'answers','{}'::jsonb,'submittedAt',null,
      'redDecision',null,'redDecidedAt',null,'nationalDecision',null,'nationalDecidedAt',null,
      'applicantName',coalesce(nullif(v_person.preferred_name,''),nullif(v_person.legal_name,''),'Applicant'),
      'email',v_person.email,'phone',v_person.phone,'mailingAddress',coalesce(v_person.mailing_address,'{}'::jsonb)
    );
  end if;

  return jsonb_build_object(
    'applicationId',v_case.application_id,'status',v_case.status,
    'qualifies',app_private.sit_screening_qualifies(v_case.screening),
    'screening',v_case.screening,'answers',v_case.answers,'submittedAt',v_case.submitted_at,
    'redDecision',v_case.red_decision,'redDecidedAt',v_case.red_decided_at,
    'nationalDecision',v_case.national_decision,'nationalDecidedAt',v_case.national_decided_at,
    'applicantName',coalesce(nullif(v_person.preferred_name,''),nullif(v_person.legal_name,''),'Applicant'),
    'email',v_person.email,'phone',v_person.phone,'mailingAddress',coalesce(v_person.mailing_address,'{}'::jsonb)
  );
end;
$$;

create or replace function app_private.save_applicant_sit_waiver(
  p_screening jsonb,
  p_answers jsonb,
  p_submit boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_app public.credential_applications%rowtype;
  v_case app_private.sit_waiver_cases%rowtype;
  v_qualifies boolean;
  v_status text;
  v_hours numeric;
begin
  if v_user is null then raise exception 'Authentication required'; end if;
  if jsonb_typeof(coalesce(p_screening,'{}'::jsonb)) <> 'object' or jsonb_typeof(coalesce(p_answers,'{}'::jsonb)) <> 'object' then
    raise exception 'Invalid SIT waiver payload';
  end if;

  select a.* into v_app
  from public.credential_applications a
  join public.people p on p.id=a.person_id
  where p.user_id=v_user and a.workflow_state not in ('withdrawn','declined','archived')
  order by a.created_at desc limit 1;
  if v_app.id is null then raise exception 'No active credentialing application found'; end if;

  if not exists (
    select 1 from public.form_submissions fs
    join public.form_templates ft on ft.id=fs.form_template_id
    where fs.application_id=v_app.id and ft.form_key='ministerial_credentials_application' and fs.status='submitted'
  ) then raise exception 'Submit your ministerial credential application before completing the SIT waiver step'; end if;

  select * into v_case from app_private.sit_waiver_cases where application_id=v_app.id for update;
  if v_case.id is not null and v_case.status not in ('not_started','draft') then
    raise exception 'This SIT waiver step has already been submitted and is locked';
  end if;

  if p_submit then
    if not (
      p_screening ? 'hasSecularIncome'
      and p_screening ? 'ministryOtherThanLeadPastor'
      and p_screening ? 'attendsAffiliatedOpenBibleChurch'
      and jsonb_typeof(p_screening->'hasSecularIncome')='boolean'
      and jsonb_typeof(p_screening->'ministryOtherThanLeadPastor')='boolean'
      and jsonb_typeof(p_screening->'attendsAffiliatedOpenBibleChurch')='boolean'
    ) then raise exception 'Answer all three SIT waiver screening questions'; end if;
  end if;

  v_qualifies := app_private.sit_screening_qualifies(coalesce(p_screening,'{}'::jsonb));
  v_status := case when p_submit and not v_qualifies then 'not_applicable' when p_submit then 'submitted' else 'draft' end;

  if p_submit and v_qualifies then
    if nullif(trim(coalesce(p_answers->>'secularOccupation','')),'') is null then raise exception 'Enter your secular occupation'; end if;
    begin v_hours := (p_answers->>'secularHoursWeekly')::numeric; exception when others then raise exception 'Enter valid weekly secular work hours'; end;
    if v_hours < 0 or v_hours > 168 then raise exception 'Enter valid weekly secular work hours'; end if;

    if jsonb_typeof(p_answers->'churchStaff') <> 'boolean' then raise exception 'Answer whether you are on staff at the church'; end if;
    if p_answers->'churchStaff'='true'::jsonb then
      begin v_hours := (p_answers->>'churchHoursWeekly')::numeric; exception when others then raise exception 'Enter valid weekly church work hours'; end;
      if v_hours < 0 or v_hours > 168 then raise exception 'Enter valid weekly church work hours'; end if;
      if jsonb_typeof(p_answers->'churchCompensated') <> 'boolean' then raise exception 'Answer whether the church compensates you'; end if;
      if p_answers->'churchCompensated'='true'::jsonb and jsonb_typeof(p_answers->'tithesMinistryIncomeToNational') <> 'boolean' then
        raise exception 'Answer the ministry-income tithe question';
      end if;
    end if;

    if nullif(trim(coalesce(p_answers->>'affiliatedChurchName','')),'') is null then raise exception 'Enter your affiliated Open Bible church'; end if;
    if nullif(trim(coalesce(p_answers->>'affiliatedChurchAddress','')),'') is null then raise exception 'Enter the church address'; end if;
    if nullif(trim(coalesce(p_answers->>'leadPastorName','')),'') is null then raise exception 'Enter the lead pastor name'; end if;
    if nullif(trim(coalesce(p_answers->>'leadPastorEmail','')),'') is null then raise exception 'Enter the lead pastor email'; end if;
    if jsonb_typeof(p_answers->'churchInFullCooperation') <> 'boolean' then raise exception 'Answer the church cooperation question'; end if;
    if nullif(trim(coalesce(p_answers->>'signatureName','')),'') is null then raise exception 'Type your name as your signature'; end if;
    if nullif(trim(coalesce(p_answers->>'signedDate','')),'') is null then raise exception 'Enter the signature date'; end if;
    if p_answers->'feeAcknowledged' <> 'true'::jsonb then raise exception 'Acknowledge the SIT waiver fee requirement'; end if;
  end if;

  insert into app_private.sit_waiver_cases(
    application_id,person_id,region_id,status,screening,answers,submitted_at,updated_at
  ) values (
    v_app.id,v_app.person_id,coalesce(v_app.region_id,v_app.suggested_region_id),v_status,
    coalesce(p_screening,'{}'::jsonb),coalesce(p_answers,'{}'::jsonb),case when p_submit then now() else null end,now()
  )
  on conflict(application_id) do update set
    region_id=excluded.region_id,status=excluded.status,screening=excluded.screening,answers=excluded.answers,
    submitted_at=excluded.submitted_at,updated_at=now()
  returning * into v_case;

  if p_submit then
    insert into public.audit_events(person_id,application_id,actor_user_id,action,details)
    values(v_app.person_id,v_app.id,v_user,
      case when v_qualifies then 'sit_waiver_submitted' else 'sit_waiver_not_applicable' end,
      jsonb_build_object('caseId',v_case.id,'qualifies',v_qualifies));
  end if;

  return app_private.current_applicant_sit_waiver_context();
end;
$$;

create or replace function app_private.current_staff_sit_waiver(p_application_id uuid)
returns jsonb
language plpgsql
stable security definer
set search_path = ''
as $$
declare
  v_case app_private.sit_waiver_cases%rowtype;
  v_app public.credential_applications%rowtype;
  v_person public.people%rowtype;
begin
  if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
  if not app_private.current_staff_can_view_application(p_application_id) then raise exception 'Not authorized for this applicant'; end if;
  select * into v_app from public.credential_applications where id=p_application_id;
  if v_app.id is null then raise exception 'Applicant not found'; end if;
  select * into v_person from public.people where id=v_app.person_id;
  select * into v_case from app_private.sit_waiver_cases where application_id=p_application_id;

  if v_case.id is null then
    return jsonb_build_object('applicationId',p_application_id,'status','not_started','qualifies',false,'screening','{}'::jsonb,'answers','{}'::jsonb,'applicantName',coalesce(nullif(v_person.preferred_name,''),nullif(v_person.legal_name,''),'Applicant'));
  end if;

  return jsonb_build_object(
    'applicationId',v_case.application_id,'caseId',v_case.id,'status',v_case.status,
    'qualifies',app_private.sit_screening_qualifies(v_case.screening),
    'screening',v_case.screening,'answers',v_case.answers,'submittedAt',v_case.submitted_at,
    'redDecision',v_case.red_decision,'redDecidedAt',v_case.red_decided_at,'redNote',v_case.red_note,
    'nationalDecision',v_case.national_decision,'nationalDecidedAt',v_case.national_decided_at,'nationalNote',v_case.national_note,
    'applicantName',coalesce(nullif(v_person.preferred_name,''),nullif(v_person.legal_name,''),'Applicant'),
    'email',v_person.email
  );
end;
$$;

create or replace function app_private.staff_sit_waiver_action(
  p_application_id uuid,
  p_action text,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_case app_private.sit_waiver_cases%rowtype;
  v_app public.credential_applications%rowtype;
  v_region uuid;
  v_is_red boolean;
begin
  if v_actor is null then raise exception 'Authentication required'; end if;
  if not app_private.current_staff_can_view_application(p_application_id) then raise exception 'Not authorized for this applicant'; end if;

  select * into v_app from public.credential_applications where id=p_application_id;
  if v_app.id is null then raise exception 'Applicant not found'; end if;
  v_region := coalesce(v_app.region_id,v_app.suggested_region_id);

  select exists(
    select 1 from public.role_assignments ra
    where ra.user_id=v_actor and ra.role_key='red'
      and ra.starts_at<=current_date and (ra.ends_at is null or ra.ends_at>=current_date)
      and (ra.region_id is null or ra.region_id=v_region)
  ) into v_is_red;
  if not v_is_red then raise exception 'Only the Regional Executive Director can record the regional SIT decision'; end if;

  select * into v_case from app_private.sit_waiver_cases where application_id=p_application_id for update;
  if v_case.id is null then raise exception 'No SIT waiver application exists'; end if;
  if v_case.status <> 'submitted' then raise exception 'The SIT waiver must be submitted before regional review'; end if;

  if p_action='red_approve' then
    update app_private.sit_waiver_cases set
      status='national_pending',red_decision='approved',red_decided_at=now(),red_decided_by=v_actor,
      red_note=nullif(trim(coalesce(p_note,'')),''),updated_at=now()
    where id=v_case.id;
    insert into public.audit_events(person_id,application_id,actor_user_id,action,details)
    values(v_app.person_id,v_app.id,v_actor,'sit_waiver_red_approved',jsonb_build_object('caseId',v_case.id,'note',nullif(trim(coalesce(p_note,'')),'')));
  elsif p_action='red_not_approve' then
    if nullif(trim(coalesce(p_note,'')),'') is null then raise exception 'Add a note explaining the regional decision'; end if;
    update app_private.sit_waiver_cases set
      status='red_not_approved',red_decision='not_approved',red_decided_at=now(),red_decided_by=v_actor,
      red_note=trim(p_note),updated_at=now()
    where id=v_case.id;
    insert into public.audit_events(person_id,application_id,actor_user_id,action,details)
    values(v_app.person_id,v_app.id,v_actor,'sit_waiver_red_not_approved',jsonb_build_object('caseId',v_case.id,'note',trim(p_note)));
  else
    raise exception 'Unsupported SIT waiver action';
  end if;

  return app_private.current_staff_sit_waiver(p_application_id);
end;
$$;

create or replace function public.current_applicant_sit_waiver_context()
returns jsonb language sql stable set search_path = ''
as $$ select app_private.current_applicant_sit_waiver_context(); $$;

create or replace function public.save_applicant_sit_waiver(p_screening jsonb,p_answers jsonb,p_submit boolean default false)
returns jsonb language sql set search_path = ''
as $$ select app_private.save_applicant_sit_waiver(p_screening,p_answers,p_submit); $$;

create or replace function public.current_staff_sit_waiver(p_application_id uuid)
returns jsonb language sql stable set search_path = ''
as $$ select app_private.current_staff_sit_waiver(p_application_id); $$;

create or replace function public.staff_sit_waiver_action(p_application_id uuid,p_action text,p_note text default null)
returns jsonb language sql set search_path = ''
as $$ select app_private.staff_sit_waiver_action(p_application_id,p_action,p_note); $$;

revoke all on function app_private.current_applicant_sit_waiver_context() from public;
revoke all on function app_private.save_applicant_sit_waiver(jsonb,jsonb,boolean) from public;
revoke all on function app_private.current_staff_sit_waiver(uuid) from public;
revoke all on function app_private.staff_sit_waiver_action(uuid,text,text) from public;
grant execute on function app_private.current_applicant_sit_waiver_context() to authenticated;
grant execute on function app_private.save_applicant_sit_waiver(jsonb,jsonb,boolean) to authenticated;
grant execute on function app_private.current_staff_sit_waiver(uuid) to authenticated;
grant execute on function app_private.staff_sit_waiver_action(uuid,text,text) to authenticated;

revoke all on function public.current_applicant_sit_waiver_context() from public;
revoke all on function public.save_applicant_sit_waiver(jsonb,jsonb,boolean) from public;
revoke all on function public.current_staff_sit_waiver(uuid) from public;
revoke all on function public.staff_sit_waiver_action(uuid,text,text) from public;
grant execute on function public.current_applicant_sit_waiver_context() to authenticated;
grant execute on function public.save_applicant_sit_waiver(jsonb,jsonb,boolean) to authenticated;
grant execute on function public.current_staff_sit_waiver(uuid) to authenticated;
grant execute on function public.staff_sit_waiver_action(uuid,text,text) to authenticated;
