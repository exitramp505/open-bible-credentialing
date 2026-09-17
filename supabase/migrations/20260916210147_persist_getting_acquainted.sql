-- GA does not ask for a credential type. Preserve the prototype's unassigned
-- intake without inventing a credential or assigning Ministerial by default.
alter table public.credential_applications alter column credential_type_id drop not null;
alter table public.transition_idempotency add column request_hash text;

-- Close omissions in the first migration before accepting persistent records.
alter table public.application_number_sequences enable row level security;
alter table public.routing_rules enable row level security;
revoke all on public.application_number_sequences, public.routing_rules from anon, authenticated;
revoke insert, update, delete, truncate, references, trigger on all tables in schema public from anon, authenticated;
-- The original view ran as its owner and bypassed exception RLS. Until a scoped
-- status DTO is implemented, deny access instead of publishing every case.
alter view public.exception_case_status set (security_invoker = true);
revoke all on public.exception_case_status from anon, authenticated;

create or replace function public.role_is_current(ra public.role_assignments)
returns boolean language sql stable as $$
  select ra.starts_at <= current_date
    and (ra.ends_at is null or ra.ends_at >= current_date)
    and exists (select 1 from public.user_accounts ua where ua.id = ra.user_id and ua.status = 'active');
$$;

-- Explicit grants work with both legacy and current Supabase defaults.
grant usage on schema public to service_role, authenticated;
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
grant select on public.organizations, public.regions, public.districts, public.churches,
  public.roles, public.credential_types, public.form_templates, public.user_accounts,
  public.people, public.credential_applications, public.form_submissions to authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.user_has_role(text, uuid, uuid),
  public.user_is_national_admin(), public.is_application_owner(uuid) from public, anon;
grant execute on function public.user_has_role(text, uuid, uuid),
  public.user_is_national_admin(), public.is_application_owner(uuid) to authenticated;

create index rate_limit_actor_action_time on public.rate_limit_events(actor_key, action, created_at);

-- One RPC is one transaction. The gateway validates/normalizes the existing GA
-- fields. No public role can call this function or perform privileged writes.
create function public.submit_getting_acquainted(
  p_key text, p_request_hash text, p_actor_key text, p_answers jsonb, p_region_code text
) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  r public.regions%rowtype;
  template_id uuid;
  person_id_new uuid;
  application_id_new uuid;
  submission_id_new uuid;
  exception_id_new uuid;
  old_result jsonb;
  old_hash text;
  result jsonb;
  sequence_number integer;
  local_year integer := extract(year from now() at time zone 'America/New_York');
  display_number text;
  safe_answers jsonb;
  sensitive_payload jsonb;
begin
  if p_key is null or p_key !~ '^[0-9a-f]{64}$'
     or p_request_hash is null or p_request_hash !~ '^[0-9a-f]{64}$'
     or p_actor_key is null or p_actor_key !~ '^[0-9a-f]{64}$'
     or p_answers is null or jsonb_typeof(p_answers) <> 'object' then
    raise exception 'invalid_submission';
  end if;
  -- Serialize retries before checking the unique idempotency row.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ga:key:' || p_key, 0));
  select ti.result, ti.request_hash into old_result, old_hash
    from public.transition_idempotency ti where ti.key = p_key;
  if found then
    if old_hash is distinct from p_request_hash then raise exception 'idempotency_conflict'; end if;
    return old_result || '{"replayed":true}'::jsonb;
  end if;

  -- Only seeded, active, onboarded regions may receive online intake.
  select * into r from public.regions where code = p_region_code and is_active and is_onboarded;
  if not found then raise exception 'region_unavailable'; end if;
  select id into template_id from public.form_templates
    where form_key = 'getting_acquainted' and version = 1 and status = 'published';
  if template_id is null then raise exception 'intake_not_configured'; end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ga:actor:' || p_actor_key, 0));
  if (select count(*) from public.rate_limit_events where actor_key = p_actor_key
      and action = 'submit_getting_acquainted' and created_at > now() - interval '1 hour') >= 5 then
    raise exception 'rate_limited';
  end if;
  insert into public.rate_limit_events(actor_key, action) values(p_actor_key, 'submit_getting_acquainted');

  insert into public.application_number_sequences(region_id, year, last_value)
    values(r.id, local_year, 1)
    on conflict(region_id, year) do update
    set last_value = public.application_number_sequences.last_value + 1
    returning last_value into sequence_number;
  display_number := r.application_display_prefix || '-' || local_year || '-' ||
    lpad(sequence_number::text, greatest(4, length(sequence_number::text)), '0');

  -- Always create a person. Email/phone never joins or claims an identity.
  insert into public.people(organization_id, legal_name, preferred_name, email, phone,
    mailing_address, home_church_name, pastor_name, pastor_email, pastor_phone)
    values(r.organization_id, p_answers->>'legalName', p_answers->>'preferredName',
      p_answers->>'email', p_answers->>'phone', p_answers->'address', p_answers->>'churchName',
      p_answers#>>'{pastor,name}', p_answers#>>'{pastor,email}', p_answers#>>'{pastor,phone}')
    returning id into person_id_new;
  -- Region owns the intake queue; person affiliation/district remains unconfirmed.
  insert into public.credential_applications(display_id, person_id, region_id, suggested_region_id,
    workflow_state, submitted_getting_acquainted_at)
    values(display_number, person_id_new, r.id, r.id, 'awaiting_routing', now())
    returning id into application_id_new;

  -- Marriage-history data is Layer C. The general form row exposes neither the
  -- applicant nor spouse payload; authorized RED/CM workflows use the split
  -- exception payload and the immutable original submission.
  safe_answers := jsonb_set(p_answers, '{marital}', '{"redacted":true}');
  safe_answers := jsonb_set(safe_answers, '{spouse}', '{"redacted":true}');
  insert into public.form_submissions(application_id, person_id, form_template_id, answers, status, submitted_at)
    values(application_id_new, person_id_new, template_id, safe_answers, 'submitted', now())
    returning id into submission_id_new;
  -- Original submitted evidence is immutable and revoked from browser roles.
  insert into public.form_submission_versions(form_submission_id, answers) values(submission_id_new, p_answers);
  if p_answers#>'{marital,previousMarriages}' = 'true'::jsonb
     or p_answers#>'{spouse,previousMarriages}' = 'true'::jsonb then
    insert into public.exception_cases(application_id, person_id, exception_kind, status, trigger_source)
      values(application_id_new, person_id_new, 'previous_marriages', 'additional_red_review_required', 'getting_acquainted')
      returning id into exception_id_new;
    sensitive_payload := jsonb_build_object(
      'marital', coalesce(p_answers->'marital', '{}'::jsonb),
      'spouse', coalesce(p_answers->'spouse', '{}'::jsonb));
    insert into public.exception_case_payloads(exception_case_id, sensitive_payload) values(exception_id_new, sensitive_payload);
  end if;
  insert into public.audit_events(person_id, application_id, action, details)
    values(person_id_new, application_id_new, 'submit_getting_acquainted',
      jsonb_build_object('fromState', 'draft_intake', 'toState', 'awaiting_routing', 'formVersion', 1));
  result := jsonb_build_object('displayId', display_number, 'workflowState', 'awaiting_routing', 'replayed', false);
  insert into public.transition_idempotency(key, application_id, action, result, request_hash)
    values(p_key, application_id_new, 'submit_getting_acquainted', result, p_request_hash);
  return result;
end;
$$;
revoke all on function public.submit_getting_acquainted(text, text, text, jsonb, text) from public, anon, authenticated;
grant execute on function public.submit_getting_acquainted(text, text, text, jsonb, text) to service_role;
