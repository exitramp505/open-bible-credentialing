create or replace function public.current_applicant_context()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'applicationId', a.id,
    'personId', p.id,
    'displayId', a.display_id,
    'workflowState', a.workflow_state,
    'regionCode', r.code,
    'districtName', d.name,
    'name', coalesce(nullif(p.preferred_name, ''), nullif(p.legal_name, ''), 'Applicant'),
    'email', p.email,
    'gettingAcquaintedAnswers', coalesce((
      select fs.answers
      from public.form_submissions fs
      join public.form_templates ft on ft.id = fs.form_template_id
      where fs.application_id = a.id and ft.form_key = 'getting_acquainted'
      order by ft.version desc, fs.updated_at desc
      limit 1
    ), '{}'::jsonb),
    'applicationFormStatus', (
      select fs.status
      from public.form_submissions fs
      join public.form_templates ft on ft.id = fs.form_template_id
      where fs.application_id = a.id and ft.form_key = 'ministerial_credentials_application'
      order by ft.version desc, fs.updated_at desc
      limit 1
    ),
    'applicationFormAnswers', coalesce((
      select fs.answers
      from public.form_submissions fs
      join public.form_templates ft on ft.id = fs.form_template_id
      where fs.application_id = a.id and ft.form_key = 'ministerial_credentials_application'
      order by ft.version desc, fs.updated_at desc
      limit 1
    ), '{}'::jsonb),
    'applicationFormSavedAt', (
      select fs.last_autosaved_at
      from public.form_submissions fs
      join public.form_templates ft on ft.id = fs.form_template_id
      where fs.application_id = a.id and ft.form_key = 'ministerial_credentials_application'
      order by ft.version desc, fs.updated_at desc
      limit 1
    ),
    'applicationFormSubmittedAt', (
      select fs.submitted_at
      from public.form_submissions fs
      join public.form_templates ft on ft.id = fs.form_template_id
      where fs.application_id = a.id and ft.form_key = 'ministerial_credentials_application'
      order by ft.version desc, fs.updated_at desc
      limit 1
    )
  )
  from public.credential_applications a
  join public.people p on p.id = a.person_id
  left join public.regions r on r.id = a.region_id
  left join public.districts d on d.id = a.district_id
  where p.user_id = (select auth.uid())
    and a.workflow_state not in ('withdrawn', 'declined', 'archived')
  order by a.created_at desc
  limit 1;
$$;

revoke all on function public.current_applicant_context() from public, anon;
grant execute on function public.current_applicant_context() to authenticated;