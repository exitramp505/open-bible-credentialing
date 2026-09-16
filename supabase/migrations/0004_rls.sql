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

revoke all on public.exception_case_payloads from anon, authenticated;
revoke all on public.form_submission_versions from anon, authenticated;
revoke all on public.application_invites from anon, authenticated;
revoke all on public.transition_idempotency from anon, authenticated;
revoke all on public.rate_limit_events from anon, authenticated;
revoke all on public.user_identities from anon, authenticated;

create or replace function public.role_is_current(ra public.role_assignments)
returns boolean
language sql
immutable
as $$
  select ra.starts_at <= current_date
     and (ra.ends_at is null or ra.ends_at >= current_date);
$$;

create or replace function public.user_is_national_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.role_assignments ra
    where ra.user_id = auth.uid()
      and ra.role_key = 'national_administrator'
      and public.role_is_current(ra)
      and ra.region_id is null
      and ra.district_id is null
  );
$$;

create or replace function public.user_has_role(p_role text, p_region_id uuid, p_district_id uuid default null)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
    when p_role = 'national_administrator' then public.user_is_national_admin()
    when p_role = 'district_director' then exists (
      select 1 from public.role_assignments ra
      where ra.user_id = auth.uid()
        and ra.role_key = 'district_director'
        and public.role_is_current(ra)
        and p_district_id is not null
        and ra.district_id is not distinct from p_district_id
        and ra.region_id is not distinct from p_region_id
    )
    when p_role in (
      'red', 'credentialing_manager', 'regional_administrator',
      'interview_coordinator', 'doctrinal_reviewer', 'advocate'
    ) then exists (
      select 1 from public.role_assignments ra
      where ra.user_id = auth.uid()
        and ra.role_key = p_role
        and public.role_is_current(ra)
        and p_region_id is not null
        and ra.region_id is not distinct from p_region_id
    )
    else false
  end;
$$;

create or replace function public.is_application_owner(p_application_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.credential_applications a
    join public.people p on p.id = a.person_id
    where a.id = p_application_id
      and p.user_id = auth.uid()
  );
$$;

grant execute on function public.user_has_role(text, uuid, uuid) to authenticated;
grant execute on function public.user_is_national_admin() to authenticated;
grant execute on function public.is_application_owner(uuid) to authenticated;

create policy "read_org_tables" on public.organizations for select to authenticated using (true);
create policy "read_regions" on public.regions for select to authenticated using (true);
create policy "read_districts" on public.districts for select to authenticated using (true);
create policy "read_churches" on public.churches for select to authenticated using (is_active);
create policy "read_roles" on public.roles for select to authenticated using (true);
create policy "read_credential_types" on public.credential_types for select to authenticated using (true);
create policy "read_form_templates" on public.form_templates for select to authenticated using (status = 'published');

create policy "own_user_account" on public.user_accounts
  for select to authenticated using (id = auth.uid());

create policy "applications_select" on public.credential_applications
for select to authenticated using (
  public.is_application_owner(id)
  or public.user_is_national_admin()
  or public.user_has_role('credentialing_manager', region_id)
  or public.user_has_role('red', region_id)
  or public.user_has_role('regional_administrator', region_id)
  or public.user_has_role('interview_coordinator', region_id)
  or (
    district_id is not null
    and public.user_has_role('district_director', region_id, district_id)
  )
  or advocate_user_id = auth.uid()
);

create policy "people_select" on public.people
for select to authenticated using (
  user_id = auth.uid()
  or public.user_is_national_admin()
  or exists (
    select 1 from public.credential_applications a
    where a.person_id = people.id
      and (
        public.user_has_role('credentialing_manager', a.region_id)
        or public.user_has_role('red', a.region_id)
        or public.user_has_role('regional_administrator', a.region_id)
        or (
          a.district_id is not null
          and public.user_has_role('district_director', a.region_id, a.district_id)
        )
      )
  )
);

create policy "owner_form_submissions" on public.form_submissions
for select to authenticated using (
  exists (
    select 1 from public.people p
    where p.id = form_submissions.person_id
      and p.user_id = auth.uid()
  )
);

create view public.exception_case_status as
  select id, application_id, person_id, status, created_at, resolved_at
  from public.exception_cases;

grant select on public.exception_case_status to authenticated;
