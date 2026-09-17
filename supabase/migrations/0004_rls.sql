create schema if not exists app_private;
revoke all on schema app_private from public, anon, authenticated;
grant usage on schema app_private to authenticated;

-- Keep privileged trigger/auth helpers out of the exposed public schema.
drop trigger if exists on_auth_user_created on auth.users;
drop function if exists public.handle_new_user();

create or replace function app_private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.user_accounts (id, email)
  values (new.id, coalesce(new.email, ''))
  on conflict (id) do nothing;

  insert into public.user_identities (user_id, provider, provider_subject)
  values (new.id, 'supabase', new.id::text)
  on conflict (provider, provider_subject) do nothing;

  return new;
end;
$$;
revoke all on function app_private.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function app_private.handle_new_user();

alter table public.organizations enable row level security;
alter table public.regions enable row level security;
alter table public.districts enable row level security;
alter table public.churches enable row level security;
alter table public.user_accounts enable row level security;
alter table public.user_identities enable row level security;
alter table public.people enable row level security;
alter table public.person_affiliations enable row level security;
alter table public.inquiries enable row level security;
alter table public.roles enable row level security;
alter table public.role_assignments enable row level security;
alter table public.credential_types enable row level security;
alter table public.application_number_sequences enable row level security;
alter table public.credential_applications enable row level security;
alter table public.form_templates enable row level security;
alter table public.form_submissions enable row level security;
alter table public.form_submission_versions enable row level security;
alter table public.exception_cases enable row level security;
alter table public.exception_case_payloads enable row level security;
alter table public.application_invites enable row level security;
alter table public.transition_idempotency enable row level security;
alter table public.audit_events enable row level security;
alter table public.review_assignments enable row level security;
alter table public.rate_limit_events enable row level security;
alter table public.routing_rules enable row level security;

-- Sensitive and server-only tables have no direct browser access.
revoke all on public.exception_case_payloads from anon, authenticated;
revoke all on public.form_submission_versions from anon, authenticated;
revoke all on public.application_invites from anon, authenticated;
revoke all on public.transition_idempotency from anon, authenticated;
revoke all on public.rate_limit_events from anon, authenticated;
revoke all on public.user_identities from anon, authenticated;
revoke all on public.audit_events from anon, authenticated;
revoke all on public.application_number_sequences from anon, authenticated;
revoke all on public.routing_rules from anon, authenticated;
revoke all on public.role_assignments from anon, authenticated;
revoke all on public.person_affiliations from anon, authenticated;
revoke all on public.inquiries from anon, authenticated;

create or replace function app_private.user_is_national_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.role_assignments ra
    where ra.user_id = (select auth.uid())
      and ra.role_key = 'national_administrator'
      and ra.starts_at <= current_date
      and (ra.ends_at is null or ra.ends_at >= current_date)
      and ra.region_id is null
      and ra.district_id is null
  );
$$;

create or replace function app_private.user_has_role(p_role text, p_region_id uuid, p_district_id uuid default null)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_role = 'national_administrator' then app_private.user_is_national_admin()
    when p_role = 'district_director' then exists (
      select 1 from public.role_assignments ra
      where ra.user_id = (select auth.uid())
        and ra.role_key = 'district_director'
        and ra.starts_at <= current_date
        and (ra.ends_at is null or ra.ends_at >= current_date)
        and p_district_id is not null
        and ra.district_id is not distinct from p_district_id
        and ra.region_id is not distinct from p_region_id
    )
    when p_role in (
      'red', 'credentialing_manager', 'regional_administrator',
      'interview_coordinator', 'doctrinal_reviewer', 'advocate'
    ) then exists (
      select 1 from public.role_assignments ra
      where ra.user_id = (select auth.uid())
        and ra.role_key = p_role
        and ra.starts_at <= current_date
        and (ra.ends_at is null or ra.ends_at >= current_date)
        and p_region_id is not null
        and ra.region_id is not distinct from p_region_id
    )
    else false
  end;
$$;

create or replace function app_private.is_application_owner(p_application_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.credential_applications a
    join public.people p on p.id = a.person_id
    where a.id = p_application_id
      and p.user_id = (select auth.uid())
  );
$$;

revoke all on function app_private.user_is_national_admin() from public, anon;
revoke all on function app_private.user_has_role(text, uuid, uuid) from public, anon;
revoke all on function app_private.is_application_owner(uuid) from public, anon;
grant execute on function app_private.user_is_national_admin() to authenticated;
grant execute on function app_private.user_has_role(text, uuid, uuid) to authenticated;
grant execute on function app_private.is_application_owner(uuid) to authenticated;

-- New Supabase projects require explicit Data API privileges.
grant usage on schema public to authenticated;
grant select on public.organizations, public.regions, public.districts, public.churches,
  public.roles, public.credential_types, public.form_templates,
  public.user_accounts, public.people, public.credential_applications,
  public.form_submissions, public.exception_cases, public.review_assignments
  to authenticated;

create policy "read_org_tables" on public.organizations
  for select to authenticated using (true);
create policy "read_regions" on public.regions
  for select to authenticated using (true);
create policy "read_districts" on public.districts
  for select to authenticated using (true);
create policy "read_churches" on public.churches
  for select to authenticated using (is_active);
create policy "read_roles" on public.roles
  for select to authenticated using (true);
create policy "read_credential_types" on public.credential_types
  for select to authenticated using (is_active);
create policy "read_form_templates" on public.form_templates
  for select to authenticated using (status = 'published');

create policy "own_user_account" on public.user_accounts
  for select to authenticated using (id = (select auth.uid()));

create policy "applications_select" on public.credential_applications
for select to authenticated using (
  app_private.is_application_owner(id)
  or app_private.user_is_national_admin()
  or app_private.user_has_role('credentialing_manager', region_id)
  or app_private.user_has_role('red', region_id)
  or app_private.user_has_role('regional_administrator', region_id)
  or app_private.user_has_role('interview_coordinator', region_id)
  or (district_id is not null and app_private.user_has_role('district_director', region_id, district_id))
  or advocate_user_id = (select auth.uid())
);

create policy "people_select" on public.people
for select to authenticated using (
  user_id = (select auth.uid())
  or app_private.user_is_national_admin()
  or exists (
    select 1 from public.credential_applications a
    where a.person_id = people.id
      and (
        app_private.user_has_role('credentialing_manager', a.region_id)
        or app_private.user_has_role('red', a.region_id)
        or app_private.user_has_role('regional_administrator', a.region_id)
        or (a.district_id is not null and app_private.user_has_role('district_director', a.region_id, a.district_id))
        or a.advocate_user_id = (select auth.uid())
      )
  )
);

create policy "owner_form_submissions" on public.form_submissions
for select to authenticated using (
  exists (
    select 1 from public.people p
    where p.id = form_submissions.person_id
      and p.user_id = (select auth.uid())
  )
  or app_private.user_is_national_admin()
  or exists (
    select 1 from public.credential_applications a
    where a.id = form_submissions.application_id
      and (
        app_private.user_has_role('credentialing_manager', a.region_id)
        or app_private.user_has_role('red', a.region_id)
        or app_private.user_has_role('regional_administrator', a.region_id)
        or app_private.user_has_role('doctrinal_reviewer', a.region_id)
      )
  )
);

create policy "exception_status_select" on public.exception_cases
for select to authenticated using (
  app_private.user_is_national_admin()
  or exists (
    select 1 from public.credential_applications a
    where a.id = exception_cases.application_id
      and (
        app_private.user_has_role('credentialing_manager', a.region_id)
        or app_private.user_has_role('red', a.region_id)
        or app_private.user_has_role('regional_administrator', a.region_id)
      )
  )
);

create policy "review_assignments_select" on public.review_assignments
for select to authenticated using (
  assignee_user_id = (select auth.uid())
  or app_private.user_is_national_admin()
  or exists (
    select 1 from public.credential_applications a
    where a.id = review_assignments.application_id
      and (
        app_private.user_has_role('credentialing_manager', a.region_id)
        or app_private.user_has_role('red', a.region_id)
        or app_private.user_has_role('regional_administrator', a.region_id)
      )
  )
);

create or replace view public.exception_case_status
with (security_invoker = true) as
  select id, application_id, person_id, status, created_at, resolved_at
  from public.exception_cases;
grant select on public.exception_case_status to authenticated;
