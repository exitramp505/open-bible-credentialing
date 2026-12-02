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
  roster_active boolean not null default false,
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
  applicant_id uuid not null references public.cc_applicants(id) on delete restrict,
  match_status text not null check (match_status in ('needs_review','matched','ignored')),
  source_created_at timestamptz,
  last_seen_at timestamptz not null default now(),
  -- Minimize stored data. Sensitive full answers remain in their source.
  metadata jsonb not null default '{}'::jsonb,
  unique(source_system,external_form_id,external_record_id),
  check (source_system <> 'jotform' or (metadata->>'region' is not null and metadata->>'region' = 'East'))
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

-- All three staff have equal access. Applicant creation and roster membership
-- are trusted server operations only; browser updates cannot change identity.
-- No browser-side deletion. Activity is append-only.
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
        execute 'grant update (match_status) on public.cc_source_records to authenticated';
      elsif t = 'cc_applicants' then
        execute 'grant update (phone,district,credential_type,status,stage,waiting_on,next_action,follow_up_on,assigned_to,notes) on public.cc_applicants to authenticated';
      else
        execute format('grant insert,update on public.%I to authenticated',t);
      end if;
      if t = 'cc_requirements' then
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
  if tg_table_name = 'cc_requirements' and tg_op = 'INSERT' then
    if new.status = 'missing' and new.source = '' then return new; end if;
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

-- Baseline mirrors the active spreadsheet, not a universal eligibility rule.
-- Staff may waive or mark any item not applicable.
create or replace function cc_private.seed_applicant_checklist()
returns trigger language plpgsql security definer set search_path = '' as $
begin
  insert into public.cc_requirements(applicant_id,requirement_key,label)
  select new.id,v.key,v.label from (values
    ('getting_acquainted','Getting Acquainted'),('approval','Approval'),
    ('application','Application'),('application_fee','Application fee'),
    ('uploads','Uploads'),('education','Educational requirements'),
    ('references','References'),('doctrine','Doctrinal assessment'),
    ('uniquely_you','Uniquely You'),('background_check','Background check'),
    ('pathwright','Pathwright'),('file_compiled','File compiled'),
    ('interview_requested','D.D. interview requested'),('interview_date','Interview date'),
    ('board_vote','Board vote'),('national_committee','National committee')
  ) as v(key,label)
  on conflict(applicant_id,requirement_key) do nothing;
  return new;
end;
$;
revoke all on function cc_private.seed_applicant_checklist() from public,anon,authenticated;
create trigger cc_seed_checklist after insert on public.cc_applicants
for each row execute function cc_private.seed_applicant_checklist();

-- A linked source submission records RECEIPT only. It does not verify
-- eligibility, grading, payment, credential decisions or overall completion.
create or replace function cc_private.record_source_receipt()
returns trigger language plpgsql security definer set search_path = '' as $
declare req_key text; req_label text;
begin
  if new.source_system <> 'jotform' or new.match_status <> 'matched' or new.applicant_id is null then return new; end if;
  if tg_op = 'UPDATE' then
    if old.applicant_id is not distinct from new.applicant_id and old.match_status = new.match_status then return new; end if;
  end if;
  select v.key,v.label into req_key,req_label from (values
    ('90424467685163','getting_acquainted','Getting Acquainted'),
    ('233254583657161','application','Application'),
    ('240225334020135','uploads','Uploads'),
    ('240047815765157','reference_request','Reference request submitted'),
    ('240047922053045','reference_pastor','Pastoral reference received'),
    ('240047901138046','reference_employer','Employer reference received'),
    ('240047739466059','reference_individual_1','Individual 1 reference received'),
    ('240047114167044','reference_individual_2','Individual 2 reference received'),
    ('240047155881052','reference_denomination','Denominational reference received'),
    ('240046330217140','doctrine','Doctrinal assessment'),
    ('240046031179145','beneficiary','Beneficiary form'),
    ('240046291623147','sit_waiver','Secular Income Tithe Waiver'),
    ('92053701401140','interview_report','Interview report')
  ) as v(form_id,key,label) where v.form_id = new.external_form_id;
  if req_key is null then return new; end if;
  insert into public.cc_requirements(applicant_id,requirement_key,label,status,source)
    values(new.applicant_id,req_key,req_label,'received','Jotform')
  on conflict(applicant_id,requirement_key) do update
    set status='received',source='Jotform'
    where cc_requirements.status='missing' and cc_requirements.source <> 'Staff';
  insert into public.cc_activity(applicant_id,actor_id,event_type,details)
    values(new.applicant_id,auth.uid(),'jotform.linked',jsonb_build_object('source_record_id',new.id,'form_id',new.external_form_id));
  return new;
end;
$;
revoke all on function cc_private.record_source_receipt() from public,anon,authenticated;
create trigger cc_source_receipt after insert or update of applicant_id,match_status on public.cc_source_records
for each row execute function cc_private.record_source_receipt();


-- Only the trusted server can reconcile a successfully read live spreadsheet.
-- No staff browser RPC can create applicants outside that source.
create table if not exists public.cc_roster_sync (
  singleton boolean primary key default true check (singleton),
  read_at timestamptz not null
);
alter table public.cc_roster_sync enable row level security;
revoke all on public.cc_roster_sync from public,anon,authenticated;
grant select,insert,update on public.cc_roster_sync to service_role;

create or replace function public.cc_sync_pipeline(p_rows jsonb,p_read_at timestamptz)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare item jsonb; req jsonb; aid uuid; n text; e text; prior record;
  seen uuid[]:=array[]::uuid[]; imported integer:=0; restored integer:=0; removed integer:=0;
  last_read timestamptz;
begin
  if p_read_at is null or p_read_at > now() + interval '5 minutes' then raise exception 'Invalid roster read time'; end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then raise exception 'Invalid roster'; end if;
  if jsonb_array_length(p_rows) not between 1 and 250 then raise exception 'Expected 1 to 250 active applicant rows'; end if;
  perform pg_advisory_xact_lock(66028001);
  select read_at into last_read from public.cc_roster_sync where singleton=true;
  if last_read is not null and p_read_at < last_read then raise exception 'Roster snapshot is stale; refresh again'; end if;
  for item in select value from jsonb_array_elements(p_rows) loop
    n:=trim(coalesce(item->>'full_name',''));
    e:=nullif(lower(trim(coalesce(item->>'email',''))),'');
    if n='' then raise exception 'Applicant name is required'; end if;
    if (select count(*) from public.cc_applicants a where lower(trim(a.full_name))=lower(n) or (e is not null and lower(trim(a.email))=e))>1 then
      raise exception 'Multiple existing identities match a pipeline row; review before syncing';
    end if;
    select id,full_name,email,roster_active into prior from public.cc_applicants a
      where lower(trim(a.full_name))=lower(n) or (e is not null and lower(trim(a.email))=e)
      for update;
    if found then
      if lower(trim(prior.full_name))<>lower(n) or
        (e is not null and prior.email is not null and lower(trim(prior.email))<>e) then
        raise exception 'Pipeline identity conflict; review before syncing';
      end if;
      aid:=prior.id;
      if aid=any(seen) then raise exception 'Duplicate pipeline identity'; end if;
      if not prior.roster_active then restored:=restored+1; end if;
      update public.cc_applicants set roster_active=true,full_name=n,email=coalesce(e,email)
      where id=aid and (not roster_active or full_name is distinct from n or (e is not null and email is distinct from e));
    else
      insert into public.cc_applicants(full_name,email,phone,credential_type,roster_active,status,stage,waiting_on,next_action)
      values(n,e,nullif(item->>'phone',''),nullif(item->>'credential_type',''),true,'active','requirements','staff','Review imported pipeline record')
      returning id into aid;
      for req in select value from jsonb_array_elements(coalesce(item->'requirements','[]'::jsonb)) loop
        insert into public.cc_requirements(applicant_id,requirement_key,label,status,source,evidence_note)
        values(aid,req->>'requirement_key',req->>'label',req->>'status','Pipeline spreadsheet',coalesce(req->>'evidence_note',''))
        on conflict(applicant_id,requirement_key) do update set status=excluded.status,source=excluded.source,evidence_note=excluded.evidence_note;
      end loop;
      imported:=imported+1;
    end if;
    seen:=array_append(seen,aid);
  end loop;
  -- Do not delete previous history. Stop showing or importing for applicants
  -- absent from the current active tab, including paused/completed/archived.
  update public.cc_applicants set roster_active=false where roster_active and not(id=any(seen));
  get diagnostics removed=row_count;
  insert into public.cc_roster_sync(singleton,read_at) values(true,p_read_at)
    on conflict(singleton) do update set read_at=excluded.read_at;
  return jsonb_build_object('inserted',imported,'restored',restored,'removed',removed);
end;
$$;
revoke all on function public.cc_sync_pipeline(jsonb,timestamptz) from public,anon,authenticated;
grant execute on function public.cc_sync_pipeline(jsonb,timestamptz) to service_role;

-- Defense in depth: source rows must refer to an active roster member. Check
-- during insert and confirmation, not just when a server fetch starts.
create or replace function cc_private.enforce_active_roster_source()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op='UPDATE' then
    if new.applicant_id is distinct from old.applicant_id then raise exception 'Source cannot be reassigned'; end if;
    if old.match_status<>'needs_review' or new.match_status not in ('matched','ignored') then
      raise exception 'Only pending source matches may be confirmed or ignored';
    end if;
  end if;
  if new.source_system='jotform' then
    if new.metadata->>'region' is distinct from 'East' then raise exception 'East source required'; end if;
    if new.external_form_id not in ('90424467685163','233254583657161','240225334020135','240047815765157','240047922053045','240047901138046','240047739466059','240047114167044','240047155881052','240046330217140','240046031179145','240046291623147','92053701401140') then
      raise exception 'Source form is not in the current numbered registry';
    end if;
  end if;
  perform 1 from public.cc_applicants where id=new.applicant_id and roster_active and status='active' for share;
  if not found then raise exception 'Applicant is no longer active on the East pipeline'; end if;
  return new;
end;
$$;
revoke all on function cc_private.enforce_active_roster_source() from public,anon,authenticated;
create trigger cc_source_scope before insert or update of match_status,applicant_id on public.cc_source_records
for each row execute function cc_private.enforce_active_roster_source();

commit;
-- Provision only the three approved existing auth user IDs via trusted administration.
