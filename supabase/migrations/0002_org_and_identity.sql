-- One Open Bible platform. Five Regions. East is the first onboarded tenant.

create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  kind text not null default 'denomination' check (kind in ('denomination'))
);

create table public.regions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  code text not null unique,
  name text not null,
  application_display_prefix text not null,
  is_active boolean not null default true,
  is_onboarded boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.districts (
  id uuid primary key default gen_random_uuid(),
  region_id uuid not null references public.regions (id),
  code text not null,
  name text not null,
  is_active boolean not null default true,
  unique (region_id, code)
);

create table public.churches (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  region_id uuid references public.regions (id),
  district_id uuid references public.districts (id),
  name text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.user_accounts (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  status text not null default 'active' check (status in ('active', 'disabled')),
  last_sign_in_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.user_identities (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.user_accounts (id) on delete cascade,
  provider text not null,
  provider_subject text not null,
  unique (provider, provider_subject)
);

create table public.people (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references public.user_accounts (id) on delete set null,
  organization_id uuid not null references public.organizations (id),
  legal_name text not null default '',
  preferred_name text not null default '',
  email text,
  phone text,
  mailing_address jsonb,
  home_church_name text,
  church_id uuid references public.churches (id),
  pastor_name text,
  pastor_email text,
  pastor_phone text,
  ministry_affiliation text,
  region_id uuid references public.regions (id),
  district_id uuid references public.districts (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.person_affiliations (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references public.people (id),
  organization_id uuid not null references public.organizations (id),
  region_id uuid references public.regions (id),
  district_id uuid references public.districts (id),
  church_id uuid references public.churches (id),
  starts_at date not null default current_date,
  ends_at date,
  is_current boolean not null default true,
  change_reason text not null default 'confirm_routing',
  changed_by uuid references public.user_accounts (id),
  created_at timestamptz not null default now()
);

create unique index one_current_affiliation_per_person
  on public.person_affiliations (person_id) where is_current;

create table public.inquiries (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references public.people (id),
  recorded_by uuid references public.user_accounts (id),
  notes text not null default '',
  occurred_at timestamptz not null default now()
);

create table public.roles (
  key text primary key,
  name text not null
);

create table public.role_assignments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.user_accounts (id) on delete cascade,
  role_key text not null references public.roles (key),
  organization_id uuid not null references public.organizations (id),
  region_id uuid references public.regions (id),
  district_id uuid references public.districts (id),
  starts_at date not null default current_date,
  ends_at date,
  granted_by uuid references public.user_accounts (id),
  created_at timestamptz not null default now(),
  constraint role_scope_check check (
    case role_key
      when 'national_administrator' then region_id is null and district_id is null
      when 'district_director' then region_id is not null and district_id is not null
      when 'red' then region_id is not null and district_id is null
      when 'credentialing_manager' then region_id is not null and district_id is null
      when 'regional_administrator' then region_id is not null and district_id is null
      when 'interview_coordinator' then region_id is not null and district_id is null
      when 'doctrinal_reviewer' then region_id is not null
      when 'advocate' then region_id is not null
      else false
    end
  )
);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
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

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
