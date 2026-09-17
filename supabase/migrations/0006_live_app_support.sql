-- Seed East districts from the repository's published routing data.
insert into public.districts (region_id, code, name)
select r.id, v.code, v.name
from public.regions r
cross join (values
  ('great_lakes', 'Great Lakes'),
  ('ind_oh', 'IND-OH'),
  ('mid_oh', 'Mid-OH'),
  ('allegheny', 'Allegheny'),
  ('atlantic', 'Atlantic'),
  ('south', 'South')
) as v(code, name)
where r.code = 'east'
on conflict (region_id, code) do update set name = excluded.name, is_active = true;

-- Register the Getting Acquainted form. Questions remain defined in application code until schema packaging is complete.
insert into public.form_templates (form_key, version, json_schema, ui_schema, sensitive_json_paths, status)
values (
  'getting_acquainted',
  1,
  '{}'::jsonb,
  '{}'::jsonb,
  '["marital.previousMarriages","marital.previousMarriagesExplanation"]'::jsonb,
  'published'
)
on conflict (form_key, version) do update
set sensitive_json_paths = excluded.sensitive_json_paths,
    status = 'published';

-- Authenticated users may read only their own role assignments; no browser writes.
grant select on public.role_assignments to authenticated;
create policy "own_role_assignments" on public.role_assignments
for select to authenticated
using (user_id = (select auth.uid()));

-- Supporting indexes for RLS and common workflow lookups.
create index if not exists idx_role_assignments_user_current
  on public.role_assignments (user_id, role_key, region_id, district_id, starts_at, ends_at);
create index if not exists idx_people_user_id on public.people (user_id);
create index if not exists idx_people_region_id on public.people (region_id);
create index if not exists idx_applications_region_state on public.credential_applications (region_id, workflow_state);
create index if not exists idx_applications_district_state on public.credential_applications (district_id, workflow_state);
create index if not exists idx_form_submissions_application on public.form_submissions (application_id);
create index if not exists idx_form_submissions_person on public.form_submissions (person_id);
create index if not exists idx_review_assignments_application on public.review_assignments (application_id);
create index if not exists idx_review_assignments_assignee on public.review_assignments (assignee_user_id, status);
create index if not exists idx_audit_events_application on public.audit_events (application_id, created_at desc);
create index if not exists idx_audit_events_person on public.audit_events (person_id, created_at desc);
create index if not exists idx_exception_cases_application on public.exception_cases (application_id);

-- Transactional server-only creation of a Getting Acquainted intake.
-- Only a trusted backend using a Supabase secret/service role key can execute this function.
create or replace function public.server_create_getting_acquainted(
  p_answers jsonb,
  p_suggested_region_code text default null
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_org_id uuid;
  v_region_id uuid;
  v_prefix text;
  v_credential_type_id uuid;
  v_template_id uuid;
  v_person_id uuid;
  v_application_id uuid;
  v_exception_id uuid;
  v_year integer;
  v_next integer;
  v_display_id text;
  v_safe_answers jsonb;
  v_previous_marriages boolean;
  v_previous_explanation text;
begin
  select id into v_org_id
  from public.organizations
  where code = 'open_bible_churches';

  if v_org_id is null then
    raise exception 'Open Bible organization seed is missing';
  end if;

  select id, application_display_prefix
    into v_region_id, v_prefix
  from public.regions
  where code = nullif(trim(p_suggested_region_code), '');

  if v_region_id is null then
    select id, application_display_prefix
      into v_region_id, v_prefix
    from public.regions
    where code = 'east';
  end if;

  select id into v_credential_type_id
  from public.credential_types
  where code = 'ministerial_license' and is_active = true;

  select id into v_template_id
  from public.form_templates
  where form_key = 'getting_acquainted' and version = 1 and status = 'published';

  if v_credential_type_id is null or v_template_id is null then
    raise exception 'Credentialing seed data is incomplete';
  end if;

  v_year := extract(year from (now() at time zone 'America/New_York'))::integer;

  insert into public.application_number_sequences (region_id, year, last_value)
  values (v_region_id, v_year, 1)
  on conflict (region_id, year)
  do update set last_value = public.application_number_sequences.last_value + 1
  returning last_value into v_next;

  v_display_id := v_prefix || '-' || v_year::text || '-' || lpad(v_next::text, 4, '0');

  v_previous_marriages := coalesce((p_answers #>> '{marital,previousMarriages}')::boolean, false);
  v_previous_explanation := nullif(trim(coalesce(p_answers #>> '{marital,previousMarriagesExplanation}', '')), '');

  -- Keep exception detail out of ordinary form answers.
  v_safe_answers := p_answers
    #- '{marital,previousMarriages}'
    #- '{marital,previousMarriagesExplanation}';

  insert into public.people (
    organization_id,
    legal_name,
    preferred_name,
    email,
    phone,
    mailing_address,
    home_church_name,
    pastor_name,
    pastor_email,
    pastor_phone
  ) values (
    v_org_id,
    coalesce(p_answers->>'legalName', ''),
    coalesce(p_answers->>'preferredName', ''),
    nullif(lower(trim(p_answers->>'email')), ''),
    nullif(trim(p_answers->>'phone'), ''),
    coalesce(p_answers->'address', '{}'::jsonb),
    nullif(trim(p_answers->>'churchName'), ''),
    nullif(trim(p_answers #>> '{pastor,name}'), ''),
    nullif(lower(trim(p_answers #>> '{pastor,email}')), ''),
    nullif(trim(p_answers #>> '{pastor,phone}'), '')
  )
  returning id into v_person_id;

  insert into public.credential_applications (
    display_id,
    person_id,
    credential_type_id,
    suggested_region_id,
    workflow_state,
    submitted_getting_acquainted_at
  ) values (
    v_display_id,
    v_person_id,
    v_credential_type_id,
    v_region_id,
    'awaiting_routing',
    now()
  )
  returning id into v_application_id;

  insert into public.form_submissions (
    application_id,
    person_id,
    form_template_id,
    answers,
    status,
    submitted_at
  ) values (
    v_application_id,
    v_person_id,
    v_template_id,
    v_safe_answers,
    'submitted',
    now()
  );

  if v_previous_marriages then
    insert into public.exception_cases (
      application_id,
      person_id,
      exception_kind,
      status,
      trigger_source
    ) values (
      v_application_id,
      v_person_id,
      'previous_marriage',
      'additional_red_review_required',
      'getting_acquainted'
    )
    returning id into v_exception_id;

    insert into public.exception_case_payloads (exception_case_id, sensitive_payload)
    values (
      v_exception_id,
      jsonb_build_object(
        'marital', jsonb_build_object(
          'previousMarriages', true,
          'previousMarriagesExplanation', v_previous_explanation
        )
      )
    );
  end if;

  insert into public.audit_events (person_id, application_id, action, details)
  values (
    v_person_id,
    v_application_id,
    'getting_acquainted_submitted',
    jsonb_build_object(
      'suggested_region_code', p_suggested_region_code,
      'additional_red_review_required', v_previous_marriages
    )
  );

  return jsonb_build_object(
    'personId', v_person_id,
    'applicationId', v_application_id,
    'displayId', v_display_id,
    'workflowState', 'awaiting_routing',
    'suggestedRegionCode', p_suggested_region_code,
    'additionalRedReviewRequired', v_previous_marriages
  );
end;
$$;

revoke all on function public.server_create_getting_acquainted(jsonb, text) from public, anon, authenticated;
grant execute on function public.server_create_getting_acquainted(jsonb, text) to service_role;
