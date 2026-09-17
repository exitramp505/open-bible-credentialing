alter table public.form_templates
  add column if not exists source_system text,
  add column if not exists source_form_id text,
  add column if not exists source_metadata jsonb not null default '{}'::jsonb;

alter table public.form_submissions
  add column if not exists last_autosaved_at timestamptz;

create unique index if not exists one_form_submission_per_application_template
  on public.form_submissions (application_id, form_template_id);

insert into public.form_templates (
  form_key,
  version,
  json_schema,
  ui_schema,
  sensitive_json_paths,
  status,
  source_system,
  source_form_id,
  source_metadata
) values (
  'ministerial_credentials_application',
  1,
  '{"type":"object","additionalProperties":true}'::jsonb,
  jsonb_build_object(
    'title', '2. Application for Ministerial Credentials',
    'autosave', true,
    'pathwayPosition', 'after_red_approval',
    'nextStep', 'uploads',
    'sections', jsonb_build_array(
      'personal',
      'church_spiritual',
      'ministry_credentials',
      'education',
      'family',
      'criminal_civil',
      'statements_standards',
      'approvals'
    )
  ),
  to_jsonb(array[
    'religiousDiscipline',
    'religiousDisciplineExplanation',
    'applicantPreviousMarriages',
    'applicantDivorces',
    'applicantAnnulments',
    'applicantPreviousMarriageCircumstances',
    'spousePreviousMarriages',
    'spouseDivorces',
    'spouseAnnulments',
    'spousePreviousMarriageCircumstances',
    'childSupportObligation',
    'childSupportExplanation',
    'childSupportCurrent',
    'minorChildrenWithoutSupport',
    'healthConcerns',
    'healthConcernsExplanation',
    'criminalConviction',
    'criminalConvictionExplanation',
    'sexualMisconduct',
    'sexualMisconductExplanation',
    'civilLiability',
    'civilLiabilityExplanation',
    'employerSued',
    'employerSuedExplanation'
  ]::text[]),
  'published',
  'jotform',
  '233254583657161',
  jsonb_build_object(
    'sourceTitle', '2. Application for Ministerial Credentials',
    'sourceUpdatedAt', '2026-07-10 08:59:28',
    'sourceQuestionCount', 129,
    'historicalSubmissionsImported', false
  )
)
on conflict (form_key, version) do update
set json_schema = excluded.json_schema,
    ui_schema = excluded.ui_schema,
    sensitive_json_paths = excluded.sensitive_json_paths,
    status = excluded.status,
    source_system = excluded.source_system,
    source_form_id = excluded.source_form_id,
    source_metadata = excluded.source_metadata;

-- Applicant browser access is limited to the applicant's own active credential file.
grant insert, update on public.form_submissions to authenticated;

drop policy if exists applicant_insert_own_form_submissions on public.form_submissions;
create policy "applicant_insert_own_form_submissions"
on public.form_submissions
for insert
to authenticated
with check (
  status = 'draft'
  and exists (
    select 1
    from public.credential_applications a
    join public.people p on p.id = a.person_id
    where a.id = form_submissions.application_id
      and p.id = form_submissions.person_id
      and p.user_id = (select auth.uid())
      and a.workflow_state = 'active_pathway'
  )
);

drop policy if exists applicant_update_own_form_submissions on public.form_submissions;
create policy "applicant_update_own_form_submissions"
on public.form_submissions
for update
to authenticated
using (
  status in ('draft', 'reopened')
  and exists (
    select 1
    from public.credential_applications a
    join public.people p on p.id = a.person_id
    where a.id = form_submissions.application_id
      and p.id = form_submissions.person_id
      and p.user_id = (select auth.uid())
      and a.workflow_state = 'active_pathway'
  )
)
with check (
  status in ('draft', 'reopened', 'submitted')
  and exists (
    select 1
    from public.credential_applications a
    join public.people p on p.id = a.person_id
    where a.id = form_submissions.application_id
      and p.id = form_submissions.person_id
      and p.user_id = (select auth.uid())
      and a.workflow_state = 'active_pathway'
  )
);

-- Doctrine-only reviewers must not automatically see this sensitive application.
drop policy if exists owner_form_submissions on public.form_submissions;
create policy "form_submissions_select"
on public.form_submissions
for select
to authenticated
using (
  exists (
    select 1 from public.people p
    where p.id = form_submissions.person_id
      and p.user_id = (select auth.uid())
  )
  or app_private.user_is_national_admin()
  or exists (
    select 1
    from public.credential_applications a
    where a.id = form_submissions.application_id
      and (
        app_private.user_has_role('credentialing_manager', a.region_id)
        or app_private.user_has_role('red', a.region_id)
        or app_private.user_has_role('regional_administrator', a.region_id)
        or (
          app_private.user_has_role('doctrinal_reviewer', a.region_id)
          and exists (
            select 1
            from public.form_templates ft
            where ft.id = form_submissions.form_template_id
              and ft.form_key = 'doctrinal_assessment'
          )
        )
      )
  )
);

create or replace function public.autosave_applicant_form(
  p_application_id uuid,
  p_form_key text,
  p_answers jsonb
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_template_id uuid;
  v_person_id uuid;
  v_submission_id uuid;
begin
  select ft.id
    into v_template_id
  from public.form_templates ft
  where ft.form_key = p_form_key
    and ft.status = 'published'
  order by ft.version desc
  limit 1;

  if v_template_id is null then
    raise exception 'Published form template not found';
  end if;

  select a.person_id
    into v_person_id
  from public.credential_applications a
  join public.people p on p.id = a.person_id
  where a.id = p_application_id
    and p.user_id = (select auth.uid())
    and a.workflow_state = 'active_pathway';

  if v_person_id is null then
    raise insufficient_privilege using message = 'Applicant cannot edit this credential file';
  end if;

  insert into public.form_submissions (
    application_id,
    person_id,
    form_template_id,
    answers,
    status,
    last_autosaved_at,
    updated_at
  ) values (
    p_application_id,
    v_person_id,
    v_template_id,
    coalesce(p_answers, '{}'::jsonb),
    'draft',
    now(),
    now()
  )
  on conflict (application_id, form_template_id)
  do update
    set answers = excluded.answers,
        last_autosaved_at = now(),
        updated_at = now()
  where public.form_submissions.status in ('draft', 'reopened')
  returning id into v_submission_id;

  if v_submission_id is null then
    raise exception 'Submitted forms cannot be changed unless staff reopens them';
  end if;

  return v_submission_id;
end;
$$;

revoke all on function public.autosave_applicant_form(uuid, text, jsonb) from public, anon;
grant execute on function public.autosave_applicant_form(uuid, text, jsonb) to authenticated;

create or replace function public.submit_applicant_form(
  p_application_id uuid,
  p_form_key text,
  p_answers jsonb
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_template_id uuid;
  v_submission_id uuid;
begin
  select ft.id
    into v_template_id
  from public.form_templates ft
  where ft.form_key = p_form_key
    and ft.status = 'published'
  order by ft.version desc
  limit 1;

  update public.form_submissions fs
  set answers = coalesce(p_answers, '{}'::jsonb),
      status = 'submitted',
      submitted_at = now(),
      last_autosaved_at = now(),
      updated_at = now()
  where fs.application_id = p_application_id
    and fs.form_template_id = v_template_id
    and fs.status in ('draft', 'reopened')
    and exists (
      select 1
      from public.credential_applications a
      join public.people p on p.id = a.person_id
      where a.id = fs.application_id
        and p.user_id = (select auth.uid())
        and a.workflow_state = 'active_pathway'
    )
  returning fs.id into v_submission_id;

  if v_submission_id is null then
    raise exception 'No editable application draft was found';
  end if;

  return v_submission_id;
end;
$$;

revoke all on function public.submit_applicant_form(uuid, text, jsonb) from public, anon;
grant execute on function public.submit_applicant_form(uuid, text, jsonb) to authenticated;

-- Final submissions are versioned once; autosaves do not create noisy history rows.
create or replace function app_private.capture_submitted_form_version()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'submitted' and old.status is distinct from 'submitted' then
    insert into public.form_submission_versions (form_submission_id, answers)
    values (new.id, new.answers);
  end if;
  return new;
end;
$$;

revoke all on function app_private.capture_submitted_form_version() from public, anon, authenticated;

drop trigger if exists capture_submitted_form_version on public.form_submissions;
create trigger capture_submitted_form_version
after update of status on public.form_submissions
for each row
execute function app_private.capture_submitted_form_version();
