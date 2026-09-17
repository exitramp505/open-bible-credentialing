create or replace function app_private.claim_application_invite(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_auth_email text;
  v_invite_id uuid;
  v_application_id uuid;
  v_person_id uuid;
  v_invite_email text;
  v_existing_user uuid;
  v_hash text;
begin
  if v_uid is null then
    raise insufficient_privilege using message = 'Sign in before claiming an invitation';
  end if;

  if nullif(trim(p_token), '') is null then
    raise exception 'Invitation token is required';
  end if;

  select lower(email) into v_auth_email
  from auth.users
  where id = v_uid;

  if v_auth_email is null then
    raise insufficient_privilege using message = 'Authenticated email is required';
  end if;

  v_hash := encode(extensions.digest(convert_to(p_token, 'UTF8'), 'sha256'), 'hex');

  select i.id, i.application_id, a.person_id, lower(i.email)
    into v_invite_id, v_application_id, v_person_id, v_invite_email
  from public.application_invites i
  join public.credential_applications a on a.id = i.application_id
  where i.token_hash = v_hash
    and i.consumed_at is null
    and i.expires_at > now()
    and a.workflow_state = 'invited'
  for update of i, a;

  if v_invite_id is null then
    raise exception 'Invitation is invalid, expired, or already used';
  end if;

  if v_invite_email is distinct from v_auth_email then
    raise insufficient_privilege using message = 'This invitation belongs to a different email address';
  end if;

  select user_id into v_existing_user
  from public.people
  where id = v_person_id
  for update;

  if v_existing_user is not null and v_existing_user <> v_uid then
    raise exception 'This credential file is already attached to another account';
  end if;

  update public.people
  set user_id = v_uid, updated_at = now()
  where id = v_person_id;

  update public.credential_applications
  set workflow_state = 'active_pathway',
      invited_at = coalesce(invited_at, now()),
      updated_at = now()
  where id = v_application_id;

  update public.application_invites
  set consumed_at = now()
  where id = v_invite_id;

  insert into public.audit_events (person_id, application_id, actor_user_id, action, details)
  values (v_person_id, v_application_id, v_uid, 'application_invite_claimed', jsonb_build_object('email', v_auth_email));

  return jsonb_build_object(
    'applicationId', v_application_id,
    'personId', v_person_id,
    'workflowState', 'active_pathway'
  );
end;
$$;

revoke all on function app_private.claim_application_invite(text) from public, anon;
grant execute on function app_private.claim_application_invite(text) to authenticated;

create or replace function public.claim_application_invite(p_token text)
returns jsonb
language sql
security invoker
set search_path = ''
as $$
  select app_private.claim_application_invite(p_token);
$$;

revoke all on function public.claim_application_invite(text) from public, anon;
grant execute on function public.claim_application_invite(text) to authenticated;

create or replace function public.current_applicant_context()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'applicationId', a.id,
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

create or replace function public.server_issue_application_invite(
  p_application_id uuid,
  p_email text,
  p_token text,
  p_expires_at timestamptz
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id uuid;
  v_hash text;
begin
  if nullif(trim(p_email), '') is null or nullif(trim(p_token), '') is null then
    raise exception 'Email and token are required';
  end if;
  if p_expires_at <= now() then
    raise exception 'Invitation expiry must be in the future';
  end if;
  if not exists (
    select 1 from public.credential_applications a
    where a.id = p_application_id and a.workflow_state = 'invited'
  ) then
    raise exception 'Application is not ready for an invitation';
  end if;

  update public.application_invites
  set consumed_at = now()
  where application_id = p_application_id and consumed_at is null;

  v_hash := encode(extensions.digest(convert_to(p_token, 'UTF8'), 'sha256'), 'hex');
  insert into public.application_invites (application_id, email, token_hash, expires_at)
  values (p_application_id, lower(trim(p_email)), v_hash, p_expires_at)
  returning id into v_id;

  update public.credential_applications
  set invited_at = coalesce(invited_at, now()), updated_at = now()
  where id = p_application_id;

  return v_id;
end;
$$;

revoke all on function public.server_issue_application_invite(uuid, text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.server_issue_application_invite(uuid, text, text, timestamptz) to service_role;

create index if not exists idx_application_invites_application_open
  on public.application_invites (application_id, expires_at)
  where consumed_at is null;