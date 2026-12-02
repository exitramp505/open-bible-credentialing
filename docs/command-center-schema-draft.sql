-- REVIEW DRAFT ONLY. Convert to a versioned migration after validation in a
-- development database. Do not run against production without review.
-- Independent of the existing applicant-facing pathway. All three approved
-- staff have equal access; applicant logins do not grant access.
begin;
create table if not exists public.cc_staff (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table public.cc_staff enable row level security;
revoke all on public.cc_staff from public, anon, authenticated;
grant select on public.cc_staff to authenticated;
create policy cc_staff_self on public.cc_staff for select to authenticated
  using (user_id = (select auth.uid()));

create table if not exists public.cc_applicants (
  id uuid primary key default gen_random_uuid(),
  full_name text not null check (length(trim(full_name)) > 0),
  email text,
  phone text,
  district text,
  credential_type text,
  status text not null default 'active' check (status in ('active','on_hold','completed','archived')),
  stage text not null default 'entry' check (stage in ('entry','requirements','interview','regional','national')),
  waiting_on text not null default 'staff' check (waiting_on in ('staff','applicant','third_party','ready')),
  next_action text not null default 'Review intake',
  follow_up_on date,
  assigned_to text,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- Do not silently merge people just because they share an email or name.
create index if not exists cc_applicants_email_idx on public.cc_applicants (lower(email));
create index if not exists cc_applicants_queue_idx on public.cc_applicants (status,waiting_on,follow_up_on);

create table if not exists public.cc_requirements (
  id uuid primary key default gen_random_uuid(),
  applicant_id uuid not null references public.cc_applicants(id) on delete restrict,
  requirement_key text not null check (length(trim(requirement_key)) > 0),
  label text not null check (length(trim(label)) > 0),
  status text not null default 'missing' check (status in ('missing','received','verified','waived','not_applicable')),
  source text not null default '',
  evidence_note text not null default '', -- Optional; staff can verify without an explanation or upload.
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(applicant_id,requirement_key)
);
create index if not exists cc_requirements_applicant_idx on public.cc_requirements(applicant_id);

create table if not exists public.cc_source_records (
  id uuid primary key default gen_random_uuid(),
  source_system text not null,
  external_form_id text not null,
  external_record_id text not null,
  applicant_id uuid references public.cc_applicants(id) on delete restrict,
  match_status text not null default 'unmatched' check (match_status in ('unmatched','needs_review','matched','ignored')),
  source_created_at timestamptz,
  last_seen_at timestamptz not null default now(),
  -- Minimize stored data. Sensitive full answers remain in their source.
  metadata jsonb not null default '{}'::jsonb,
  unique(source_system,external_form_id,external_record_id),
  check (match_status <> 'matched' or applicant_id is not null)
);
create index if not exists cc_source_records_match_idx on public.cc_source_records(match_status);

create table if not exists public.cc_activity (
  id uuid primary key default gen_random_uuid(),
  applicant_id uuid not null references public.cc_applicants(id) on delete restrict,
  actor_id uuid,
  event_type text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists cc_activity_applicant_idx on public.cc_activity(applicant_id,created_at desc);

-- Every new public table has RLS and explicit grants. Staff may create and
-- update records; no browser-side deletion. Activity is append-only.
do $$
declare t text;
begin
  foreach t in array array['cc_applicants','cc_requirements','cc_source_records','cc_activity']
  loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from public, anon, authenticated',t);
    execute format('grant select on public.%I to authenticated',t);
    execute format('create policy cc_read on public.%I for select to authenticated using (exists (select 1 from public.cc_staff s where s.user_id = (select auth.uid())))',t);
    if t in ('cc_applicants','cc_requirements','cc_source_records') then
      if t = 'cc_source_records' then
        execute 'grant update (applicant_id,match_status) on public.cc_source_records to authenticated';
      else
        execute format('grant insert,update on public.%I to authenticated',t);
      end if;
      if t <> 'cc_source_records' then
        execute format('create policy cc_insert on public.%I for insert to authenticated with check (exists (select 1 from public.cc_staff s where s.user_id = (select auth.uid())))',t);
      end if;
      execute format('create policy cc_update on public.%I for update to authenticated using (exists (select 1 from public.cc_staff s where s.user_id = (select auth.uid()))) with check (exists (select 1 from public.cc_staff s where s.user_id = (select auth.uid())))',t);
    end if;
  end loop;
end $$;
grant select,insert,update,delete on public.cc_staff,public.cc_applicants,public.cc_requirements,public.cc_source_records,public.cc_activity to service_role;

-- The audit trigger deliberately omits raw personal data; record only what
-- changed and who did it. SECURITY DEFINER is limited to the trigger, not an API.
create schema if not exists cc_private;
revoke all on schema cc_private from public,anon,authenticated;
create or replace function cc_private.record_change()
returns trigger language plpgsql security definer set search_path = '' as $$
declare aid uuid; changed text[];
begin
  if tg_table_name = 'cc_applicants' then aid := new.id; else aid := new.applicant_id; end if;
  if tg_op = 'UPDATE' then
    select array_agg(k order by k) into changed
    from jsonb_object_keys(to_jsonb(new)) as keys(k)
    where k <> 'updated_at' and (to_jsonb(new)->k) is distinct from (to_jsonb(old)->k);
  else
    changed := array[]::text[];
  end if;
  if tg_op = 'INSERT' or coalesce(cardinality(changed),0)>0 then
    insert into public.cc_activity(applicant_id,actor_id,event_type,details)
    values(aid,auth.uid(),tg_table_name || '.' || lower(tg_op),jsonb_build_object('record_id',new.id,'changed_fields',coalesce(changed,array[]::text[])));
  end if;
  return new;
end;
$$;
revoke all on function cc_private.record_change() from public,anon,authenticated;
-- Use AFTER INSERT so the referenced applicant exists; timestamp updates
-- are handled in a separate BEFORE UPDATE trigger.
create or replace function cc_private.touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end;
$$;
revoke all on function cc_private.touch_updated_at() from public,anon,authenticated;
create trigger cc_applicant_touch before update on public.cc_applicants for each row execute function cc_private.touch_updated_at();
create trigger cc_requirement_touch before update on public.cc_requirements for each row execute function cc_private.touch_updated_at();
create trigger cc_applicant_audit after insert or update on public.cc_applicants for each row execute function cc_private.record_change();
create trigger cc_requirement_audit after insert or update on public.cc_requirements for each row execute function cc_private.record_change();
commit;
-- Provision only the three approved existing auth user IDs using trusted
-- administration. Do not infer membership from applicant credentials or email.
