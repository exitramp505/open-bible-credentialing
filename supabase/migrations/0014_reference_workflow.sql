create table public.reference_sets (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null unique references public.credential_applications(id) on delete cascade,
  person_id uuid not null references public.people(id) on delete cascade,
  region_id uuid references public.regions(id),
  district_id uuid references public.districts(id),
  pastor_available boolean,
  pastor_unavailable_explanation text,
  required_core_count integer not null default 3 check (required_core_count = 3),
  denomination_required boolean not null default false,
  status text not null default 'draft' check (status in ('draft','in_progress','completed','cancelled')),
  sent_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.reference_requests (
  id uuid primary key default gen_random_uuid(),
  reference_set_id uuid not null references public.reference_sets(id) on delete cascade,
  application_id uuid not null references public.credential_applications(id) on delete cascade,
  person_id uuid not null references public.people(id) on delete cascade,
  region_id uuid references public.regions(id),
  district_id uuid references public.districts(id),
  slot_number integer check (slot_number between 1 and 3),
  is_supplemental boolean not null default false,
  reference_type text not null check (reference_type in ('pastor','pastor_substitute','employer','individual','denomination')),
  recipient_name text not null,
  recipient_email text not null,
  recipient_phone text,
  relationship_capacity text,
  organization_name text,
  status text not null default 'draft' check (status in ('draft','queued','sent','delivered','opened','submitted','expired','replaced','cancelled','delivery_failed')),
  sent_at timestamptz,
  delivered_at timestamptz,
  opened_at timestamptz,
  submitted_at timestamptz,
  expires_at timestamptz,
  replaced_by_request_id uuid references public.reference_requests(id),
  provider_message_id text,
  reminder_count integer not null default 0 check (reminder_count >= 0),
  last_reminder_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((is_supplemental and slot_number is null and reference_type='denomination') or (not is_supplemental and slot_number is not null and reference_type<>'denomination'))
);

create unique index reference_requests_active_slot_uq on public.reference_requests(reference_set_id, slot_number)
where not is_supplemental and status not in ('replaced','cancelled');
create unique index reference_requests_active_denomination_uq on public.reference_requests(reference_set_id)
where is_supplemental and reference_type='denomination' and status not in ('replaced','cancelled');

create table public.reference_request_tokens (
  reference_request_id uuid primary key references public.reference_requests(id) on delete cascade,
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz
);

create table public.reference_submissions (
  id uuid primary key default gen_random_uuid(),
  reference_request_id uuid not null unique references public.reference_requests(id) on delete cascade,
  application_id uuid not null references public.credential_applications(id) on delete cascade,
  person_id uuid not null references public.people(id) on delete cascade,
  region_id uuid references public.regions(id),
  district_id uuid references public.districts(id),
  template_key text not null,
  template_version integer not null default 1,
  answers jsonb not null default '{}'::jsonb,
  flags jsonb not null default '{}'::jsonb,
  submitted_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table public.reference_delivery_events (
  id uuid primary key default gen_random_uuid(),
  reference_request_id uuid references public.reference_requests(id) on delete cascade,
  provider text not null default 'resend',
  provider_event_id text,
  event_type text not null,
  occurred_at timestamptz not null default now(),
  payload_summary jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique(provider, provider_event_id)
);

create table public.email_delivery_log (
  id uuid primary key default gen_random_uuid(),
  application_id uuid references public.credential_applications(id) on delete cascade,
  reference_request_id uuid references public.reference_requests(id) on delete set null,
  template_key text not null,
  recipient_email text not null,
  provider text not null default 'resend',
  provider_message_id text,
  status text not null default 'queued',
  error_summary text,
  sent_at timestamptz,
  last_event_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index reference_sets_region_status_idx on public.reference_sets(region_id,status);
create index reference_requests_application_idx on public.reference_requests(application_id,status);
create index reference_requests_region_status_idx on public.reference_requests(region_id,status);
create index reference_requests_provider_message_idx on public.reference_requests(provider_message_id) where provider_message_id is not null;
create index reference_submissions_application_idx on public.reference_submissions(application_id,submitted_at desc);
create index reference_submissions_region_idx on public.reference_submissions(region_id,submitted_at desc);
create index reference_delivery_events_request_idx on public.reference_delivery_events(reference_request_id,occurred_at desc);
create index email_delivery_log_application_idx on public.email_delivery_log(application_id,created_at desc);
create index email_delivery_log_provider_message_idx on public.email_delivery_log(provider_message_id) where provider_message_id is not null;

alter table public.reference_sets enable row level security;
alter table public.reference_requests enable row level security;
alter table public.reference_request_tokens enable row level security;
alter table public.reference_submissions enable row level security;
alter table public.reference_delivery_events enable row level security;
alter table public.email_delivery_log enable row level security;

revoke all on public.reference_sets, public.reference_requests, public.reference_request_tokens, public.reference_submissions, public.reference_delivery_events, public.email_delivery_log from anon, authenticated;
grant select,insert,update on public.reference_sets to authenticated;
grant select,insert,update,delete on public.reference_requests to authenticated;
grant select on public.reference_submissions, public.reference_delivery_events, public.email_delivery_log to authenticated;
grant all on public.reference_sets, public.reference_requests, public.reference_request_tokens, public.reference_submissions, public.reference_delivery_events, public.email_delivery_log to service_role;

create policy reference_sets_select on public.reference_sets for select to authenticated using (
  app_private.is_application_owner(application_id)
  or app_private.user_is_national_admin()
  or app_private.user_has_role('credentialing_manager',region_id)
  or app_private.user_has_role('red',region_id)
  or app_private.user_has_role('regional_administrator',region_id)
  or (district_id is not null and app_private.user_has_role('district_director',region_id,district_id))
);
create policy reference_sets_insert_applicant on public.reference_sets for insert to authenticated with check (
  app_private.is_application_owner(application_id) and person_id = (select a.person_id from public.credential_applications a where a.id=application_id)
);
create policy reference_sets_update_applicant on public.reference_sets for update to authenticated using (
  app_private.is_application_owner(application_id) and status in ('draft','in_progress')
) with check (
  app_private.is_application_owner(application_id) and status in ('draft','in_progress')
);

create policy reference_requests_select on public.reference_requests for select to authenticated using (
  app_private.is_application_owner(application_id)
  or app_private.user_is_national_admin()
  or app_private.user_has_role('credentialing_manager',region_id)
  or app_private.user_has_role('red',region_id)
  or app_private.user_has_role('regional_administrator',region_id)
  or (district_id is not null and app_private.user_has_role('district_director',region_id,district_id))
);
create policy reference_requests_insert_applicant on public.reference_requests for insert to authenticated with check (
  app_private.is_application_owner(application_id) and status='draft'
);
create policy reference_requests_update_applicant on public.reference_requests for update to authenticated using (
  app_private.is_application_owner(application_id) and status='draft'
) with check (
  app_private.is_application_owner(application_id) and status='draft'
);
create policy reference_requests_delete_applicant on public.reference_requests for delete to authenticated using (
  app_private.is_application_owner(application_id) and status='draft'
);

create policy reference_submissions_staff_select on public.reference_submissions for select to authenticated using (
  app_private.user_is_national_admin()
  or app_private.user_has_role('credentialing_manager',region_id)
  or app_private.user_has_role('red',region_id)
  or app_private.user_has_role('regional_administrator',region_id)
  or (district_id is not null and app_private.user_has_role('district_director',region_id,district_id))
);
create policy reference_delivery_staff_select on public.reference_delivery_events for select to authenticated using (
  exists (select 1 from public.reference_requests rr where rr.id=reference_request_id and (
    app_private.user_is_national_admin()
    or app_private.user_has_role('credentialing_manager',rr.region_id)
    or app_private.user_has_role('red',rr.region_id)
    or app_private.user_has_role('regional_administrator',rr.region_id)
    or (rr.district_id is not null and app_private.user_has_role('district_director',rr.region_id,rr.district_id))
  ))
);
create policy email_delivery_staff_select on public.email_delivery_log for select to authenticated using (
  application_id is not null and exists (select 1 from public.credential_applications a where a.id=application_id and (
    app_private.user_is_national_admin()
    or app_private.user_has_role('credentialing_manager',coalesce(a.region_id,a.suggested_region_id))
    or app_private.user_has_role('red',coalesce(a.region_id,a.suggested_region_id))
    or app_private.user_has_role('regional_administrator',coalesce(a.region_id,a.suggested_region_id))
    or (a.district_id is not null and app_private.user_has_role('district_director',coalesce(a.region_id,a.suggested_region_id),a.district_id))
  ))
);

create or replace function app_private.reference_template_key(p_type text)
returns text language sql immutable set search_path='' as $$
  select case p_type when 'pastor' then 'reference_pastor' when 'employer' then 'reference_employer' when 'denomination' then 'reference_denomination' else 'reference_individual' end;
$$;
revoke execute on function app_private.reference_template_key(text) from public,anon,authenticated;
grant execute on function app_private.reference_template_key(text) to service_role;

create or replace function app_private.reference_token_hash(p_token text)
returns text language sql immutable set search_path='' as $$
  select encode(extensions.digest(coalesce(p_token,''),'sha256'),'hex');
$$;
revoke execute on function app_private.reference_token_hash(text) from public,anon,authenticated;
grant execute on function app_private.reference_token_hash(text) to service_role;

create or replace function public.current_applicant_reference_context()
returns jsonb language sql stable security invoker set search_path='' as $$
  with owned as (
    select a.id as application_id,a.person_id,coalesce(a.region_id,a.suggested_region_id) as region_id,a.district_id
    from public.credential_applications a join public.people p on p.id=a.person_id
    where p.user_id=(select auth.uid()) and a.workflow_state not in ('withdrawn','declined','archived')
    order by a.created_at desc limit 1
  ), rs as (
    select s.* from public.reference_sets s join owned o on o.application_id=s.application_id
  )
  select jsonb_build_object(
    'applicationId',o.application_id,
    'referenceSetId',rs.id,
    'pastorAvailable',rs.pastor_available,
    'pastorUnavailableExplanation',coalesce(rs.pastor_unavailable_explanation,''),
    'denominationRequired',coalesce(rs.denomination_required,false),
    'status',coalesce(rs.status,'not_started'),
    'requiredCoreCount',coalesce(rs.required_core_count,3),
    'submittedCoreCount',coalesce((select count(*) from public.reference_requests r where r.reference_set_id=rs.id and not r.is_supplemental and r.status='submitted'),0),
    'denominationSubmitted',coalesce((select bool_or(r.status='submitted') from public.reference_requests r where r.reference_set_id=rs.id and r.is_supplemental and r.reference_type='denomination'),false),
    'requests',coalesce((select jsonb_agg(jsonb_build_object(
      'id',r.id,'slotNumber',r.slot_number,'isSupplemental',r.is_supplemental,'referenceType',r.reference_type,
      'recipientName',r.recipient_name,'recipientEmail',r.recipient_email,'recipientPhone',coalesce(r.recipient_phone,''),
      'relationshipCapacity',coalesce(r.relationship_capacity,''),'organizationName',coalesce(r.organization_name,''),
      'status',r.status,'sentAt',r.sent_at,'deliveredAt',r.delivered_at,'openedAt',r.opened_at,'submittedAt',r.submitted_at,
      'reminderCount',r.reminder_count,'lastReminderAt',r.last_reminder_at
    ) order by r.is_supplemental,r.slot_number nulls last,r.created_at) from public.reference_requests r where r.reference_set_id=rs.id and r.status not in ('replaced','cancelled')),'[]'::jsonb)
  ) from owned o left join rs on true;
$$;
revoke execute on function public.current_applicant_reference_context() from public,anon;
grant execute on function public.current_applicant_reference_context() to authenticated;

create or replace function public.current_staff_context()
returns jsonb language sql stable security invoker set search_path='' as $$
  select case when count(ra.id)=0 then null else jsonb_build_object(
    'userId',(select auth.uid()),
    'email',max(ua.email),
    'roles',jsonb_agg(jsonb_build_object('role',ra.role_key,'regionId',ra.region_id,'districtId',ra.district_id) order by ra.role_key)
  ) end
  from public.user_accounts ua
  join public.role_assignments ra on ra.user_id=ua.id
  where ua.id=(select auth.uid()) and ra.starts_at<=current_date and (ra.ends_at is null or ra.ends_at>=current_date)
    and ra.role_key in ('national_administrator','credentialing_manager','red','regional_administrator','district_director','interview_coordinator');
$$;
revoke execute on function public.current_staff_context() from public,anon;
grant execute on function public.current_staff_context() to authenticated;

create or replace function public.save_applicant_reference_contacts(p_application_id uuid,p_pastor_available boolean,p_pastor_unavailable_explanation text,p_contacts jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  v_person uuid; v_region uuid; v_district uuid; v_set uuid; v_answers jsonb := '{}'::jsonb;
  v_denomination_required boolean := false; v_contact jsonb; v_slot int; v_type text; v_name text; v_email text; v_phone text; v_relationship text; v_org text;
  v_core_count int := 0; v_denom_count int := 0; v_emails text[] := array[]::text[];
begin
  if not app_private.is_application_owner(p_application_id) then raise exception 'Application not found'; end if;
  select a.person_id,coalesce(a.region_id,a.suggested_region_id),a.district_id into v_person,v_region,v_district from public.credential_applications a where a.id=p_application_id and a.workflow_state='active_pathway';
  if v_person is null then raise exception 'References are not open for this application'; end if;
  select fs.answers into v_answers from public.form_submissions fs join public.form_templates ft on ft.id=fs.form_template_id where fs.application_id=p_application_id and ft.form_key='ministerial_credentials_application' and fs.status='submitted' order by fs.updated_at desc limit 1;
  if v_answers is null then raise exception 'Submit the ministerial credential application before references'; end if;
  v_denomination_required := lower(coalesce(v_answers->>'currentCredential',''))='yes' or lower(coalesce(v_answers->>'formerCredential',''))='yes';
  if p_pastor_available is null then raise exception 'Indicate whether you currently have a pastor'; end if;
  if not p_pastor_available and nullif(trim(coalesce(p_pastor_unavailable_explanation,'')),'') is null then raise exception 'Explain why you do not currently have a pastor'; end if;
  if jsonb_typeof(p_contacts)<>'array' then raise exception 'Reference contacts must be an array'; end if;
  insert into public.reference_sets(application_id,person_id,region_id,district_id,pastor_available,pastor_unavailable_explanation,denomination_required,status,updated_at)
  values(p_application_id,v_person,v_region,v_district,p_pastor_available,nullif(trim(coalesce(p_pastor_unavailable_explanation,'')),''),v_denomination_required,'draft',now())
  on conflict(application_id) do update set region_id=excluded.region_id,district_id=excluded.district_id,pastor_available=excluded.pastor_available,pastor_unavailable_explanation=excluded.pastor_unavailable_explanation,denomination_required=excluded.denomination_required,updated_at=now() returning id into v_set;
  if exists(select 1 from public.reference_requests r where r.reference_set_id=v_set and r.status<>'draft' and r.status not in ('replaced','cancelled')) then raise exception 'Reference requests have already been sent. Use the reminder or replacement controls instead.'; end if;
  delete from public.reference_requests where reference_set_id=v_set and status='draft';
  for v_contact in select value from jsonb_array_elements(p_contacts) loop
    v_slot := nullif(v_contact->>'slotNumber','')::int; v_type := lower(trim(coalesce(v_contact->>'referenceType',''))); v_name := trim(coalesce(v_contact->>'recipientName','')); v_email := lower(trim(coalesce(v_contact->>'recipientEmail',''))); v_phone := nullif(trim(coalesce(v_contact->>'recipientPhone','')),''); v_relationship := nullif(trim(coalesce(v_contact->>'relationshipCapacity','')),''); v_org := nullif(trim(coalesce(v_contact->>'organizationName','')),'');
    if v_name='' or v_email='' or position('@' in v_email)=0 then raise exception 'Every reference needs a valid name and email'; end if;
    if v_email=any(v_emails) then raise exception 'Each reference must use a different email address'; end if;
    v_emails := array_append(v_emails,v_email);
    if v_type='denomination' then
      if not v_denomination_required then raise exception 'A denomination reference is not required for this application'; end if;
      if v_slot is not null then raise exception 'Denomination reference cannot use a core slot'; end if;
      v_denom_count := v_denom_count+1;
      insert into public.reference_requests(reference_set_id,application_id,person_id,region_id,district_id,slot_number,is_supplemental,reference_type,recipient_name,recipient_email,recipient_phone,relationship_capacity,organization_name) values(v_set,p_application_id,v_person,v_region,v_district,null,true,'denomination',v_name,v_email,v_phone,v_relationship,v_org);
    else
      if v_slot not between 1 and 3 then raise exception 'Three core reference slots are required'; end if;
      if v_slot=1 then
        if p_pastor_available and v_type<>'pastor' then raise exception 'Reference 1 must be your pastor'; end if;
        if not p_pastor_available and v_type<>'pastor_substitute' then raise exception 'Reference 1 must be the pastor substitute'; end if;
      elsif v_type not in ('employer','individual') then raise exception 'References 2 and 3 must be individual or employer references'; end if;
      v_core_count := v_core_count+1;
      insert into public.reference_requests(reference_set_id,application_id,person_id,region_id,district_id,slot_number,is_supplemental,reference_type,recipient_name,recipient_email,recipient_phone,relationship_capacity,organization_name) values(v_set,p_application_id,v_person,v_region,v_district,v_slot,false,v_type,v_name,v_email,v_phone,v_relationship,v_org);
    end if;
  end loop;
  if v_core_count<>3 or (select count(distinct slot_number) from public.reference_requests where reference_set_id=v_set and status='draft' and not is_supplemental)<>3 then raise exception 'Exactly three core references are required'; end if;
  if v_denomination_required and v_denom_count<>1 then raise exception 'A denomination reference is required because prior or current credentials were reported'; end if;
  if not v_denomination_required and v_denom_count<>0 then raise exception 'Unexpected denomination reference'; end if;
  return public.current_applicant_reference_context();
end;
$$;
revoke execute on function public.save_applicant_reference_contacts(uuid,boolean,text,jsonb) from public,anon;
grant execute on function public.save_applicant_reference_contacts(uuid,boolean,text,jsonb) to authenticated;

create or replace function public.server_prepare_reference_send(p_application_id uuid,p_user_id uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare v_set public.reference_sets%rowtype; v_person public.people%rowtype; v_row public.reference_requests%rowtype; v_token text; v_items jsonb := '[]'::jsonb; v_core int; v_denom int;
begin
  select s.* into v_set from public.reference_sets s join public.credential_applications a on a.id=s.application_id join public.people p on p.id=a.person_id where s.application_id=p_application_id and p.user_id=p_user_id and a.workflow_state='active_pathway';
  if v_set.id is null then raise exception 'Reference set not found'; end if;
  select p.* into v_person from public.people p where p.id=v_set.person_id;
  select count(*) into v_core from public.reference_requests where reference_set_id=v_set.id and not is_supplemental and status='draft';
  select count(*) into v_denom from public.reference_requests where reference_set_id=v_set.id and is_supplemental and status='draft';
  if v_core<>3 or (v_set.denomination_required and v_denom<>1) or (not v_set.denomination_required and v_denom<>0) then raise exception 'Reference contacts are incomplete'; end if;
  if exists(select 1 from public.reference_requests where reference_set_id=v_set.id and status not in ('draft','replaced','cancelled')) then raise exception 'Reference requests have already been sent'; end if;
  for v_row in select * from public.reference_requests where reference_set_id=v_set.id and status='draft' order by is_supplemental,slot_number nulls last loop
    v_token := encode(extensions.gen_random_bytes(32),'hex');
    insert into public.reference_request_tokens(reference_request_id,token_hash,expires_at) values(v_row.id,app_private.reference_token_hash(v_token),now()+interval '21 days') on conflict(reference_request_id) do update set token_hash=excluded.token_hash,created_at=now(),expires_at=excluded.expires_at,revoked_at=null;
    update public.reference_requests set status='queued',expires_at=now()+interval '21 days',updated_at=now() where id=v_row.id;
    v_items := v_items || jsonb_build_array(jsonb_build_object('requestId',v_row.id,'recipientName',v_row.recipient_name,'recipientEmail',v_row.recipient_email,'referenceType',v_row.reference_type,'templateKey',app_private.reference_template_key(v_row.reference_type),'token',v_token));
  end loop;
  update public.reference_sets set status='in_progress',sent_at=coalesce(sent_at,now()),updated_at=now() where id=v_set.id;
  insert into public.audit_events(person_id,application_id,actor_user_id,action,details) values(v_set.person_id,v_set.application_id,p_user_id,'reference_requests_queued',jsonb_build_object('reference_set_id',v_set.id,'count',jsonb_array_length(v_items)));
  return jsonb_build_object('applicationId',v_set.application_id,'applicantName',coalesce(nullif(v_person.preferred_name,''),nullif(v_person.legal_name,''),'Applicant'),'applicantEmail',v_person.email,'items',v_items);
end;
$$;
revoke execute on function public.server_prepare_reference_send(uuid,uuid) from public,anon,authenticated;
grant execute on function public.server_prepare_reference_send(uuid,uuid) to service_role;

create or replace function public.server_mark_reference_email_result(p_request_id uuid,p_provider_message_id text,p_success boolean,p_error text default null,p_is_reminder boolean default false)
returns void language plpgsql security invoker set search_path='' as $$
declare v_r public.reference_requests%rowtype;
begin
  select * into v_r from public.reference_requests where id=p_request_id; if v_r.id is null then raise exception 'Reference request not found'; end if;
  if p_success then update public.reference_requests set status=case when status='submitted' then status else 'sent' end,provider_message_id=p_provider_message_id,sent_at=coalesce(sent_at,now()),reminder_count=reminder_count+case when p_is_reminder then 1 else 0 end,last_reminder_at=case when p_is_reminder then now() else last_reminder_at end,updated_at=now() where id=p_request_id;
  else update public.reference_requests set status=case when status='submitted' then status else 'delivery_failed' end,updated_at=now() where id=p_request_id; end if;
  insert into public.email_delivery_log(application_id,reference_request_id,template_key,recipient_email,provider_message_id,status,error_summary,sent_at,last_event_at) values(v_r.application_id,v_r.id,case when p_is_reminder then 'reference_reminder' else 'reference_request' end,v_r.recipient_email,p_provider_message_id,case when p_success then 'sent' else 'failed' end,left(p_error,500),case when p_success then now() else null end,now());
end;
$$;
revoke execute on function public.server_mark_reference_email_result(uuid,text,boolean,text,boolean) from public,anon,authenticated;
grant execute on function public.server_mark_reference_email_result(uuid,text,boolean,text,boolean) to service_role;

create or replace function public.server_prepare_reference_reminder(p_request_id uuid,p_user_id uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare v_r public.reference_requests%rowtype; v_p public.people%rowtype; v_token text;
begin
  select r.* into v_r from public.reference_requests r join public.people p on p.id=r.person_id where r.id=p_request_id and p.user_id=p_user_id;
  if v_r.id is null then raise exception 'Reference request not found'; end if;
  if v_r.status in ('submitted','replaced','cancelled','expired','draft') then raise exception 'This reference cannot be reminded'; end if;
  if v_r.last_reminder_at is not null and v_r.last_reminder_at>now()-interval '24 hours' then raise exception 'A reminder was sent recently'; end if;
  select * into v_p from public.people where id=v_r.person_id;
  v_token := encode(extensions.gen_random_bytes(32),'hex');
  insert into public.reference_request_tokens(reference_request_id,token_hash,expires_at) values(v_r.id,app_private.reference_token_hash(v_token),now()+interval '21 days') on conflict(reference_request_id) do update set token_hash=excluded.token_hash,created_at=now(),expires_at=excluded.expires_at,revoked_at=null;
  update public.reference_requests set expires_at=now()+interval '21 days',updated_at=now() where id=v_r.id;
  return jsonb_build_object('requestId',v_r.id,'recipientName',v_r.recipient_name,'recipientEmail',v_r.recipient_email,'referenceType',v_r.reference_type,'templateKey',app_private.reference_template_key(v_r.reference_type),'token',v_token,'applicantName',coalesce(nullif(v_p.preferred_name,''),nullif(v_p.legal_name,''),'Applicant'));
end;
$$;
revoke execute on function public.server_prepare_reference_reminder(uuid,uuid) from public,anon,authenticated;
grant execute on function public.server_prepare_reference_reminder(uuid,uuid) to service_role;

create or replace function public.server_replace_reference(p_request_id uuid,p_user_id uuid,p_reference_type text,p_recipient_name text,p_recipient_email text,p_recipient_phone text default null,p_relationship_capacity text default null,p_organization_name text default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare v_old public.reference_requests%rowtype; v_new uuid; v_type text; v_email text; v_token text; v_p public.people%rowtype;
begin
  select r.* into v_old from public.reference_requests r join public.people p on p.id=r.person_id where r.id=p_request_id and p.user_id=p_user_id;
  if v_old.id is null then raise exception 'Reference request not found'; end if;
  if v_old.status in ('submitted','replaced','cancelled') then raise exception 'A completed or inactive reference cannot be replaced'; end if;
  v_type := lower(trim(coalesce(p_reference_type,''))); v_email := lower(trim(coalesce(p_recipient_email,'')));
  if trim(coalesce(p_recipient_name,''))='' or v_email='' or position('@' in v_email)=0 then raise exception 'Replacement reference needs a valid name and email'; end if;
  if v_old.is_supplemental then v_type:='denomination'; elsif v_old.slot_number=1 then v_type:=v_old.reference_type; elsif v_type not in ('individual','employer') then raise exception 'Replacement must be an individual or employer'; end if;
  if exists(select 1 from public.reference_requests r where r.reference_set_id=v_old.reference_set_id and r.id<>v_old.id and r.status not in ('replaced','cancelled') and lower(r.recipient_email)=v_email) then raise exception 'That email is already used by another active reference'; end if;
  update public.reference_requests set status='replaced',updated_at=now() where id=v_old.id; update public.reference_request_tokens set revoked_at=now() where reference_request_id=v_old.id;
  insert into public.reference_requests(reference_set_id,application_id,person_id,region_id,district_id,slot_number,is_supplemental,reference_type,recipient_name,recipient_email,recipient_phone,relationship_capacity,organization_name,status,expires_at) values(v_old.reference_set_id,v_old.application_id,v_old.person_id,v_old.region_id,v_old.district_id,v_old.slot_number,v_old.is_supplemental,v_type,trim(p_recipient_name),v_email,nullif(trim(coalesce(p_recipient_phone,'')),''),nullif(trim(coalesce(p_relationship_capacity,'')),''),nullif(trim(coalesce(p_organization_name,'')),''),'queued',now()+interval '21 days') returning id into v_new;
  update public.reference_requests set replaced_by_request_id=v_new where id=v_old.id;
  v_token := encode(extensions.gen_random_bytes(32),'hex'); insert into public.reference_request_tokens(reference_request_id,token_hash,expires_at) values(v_new,app_private.reference_token_hash(v_token),now()+interval '21 days');
  select * into v_p from public.people where id=v_old.person_id;
  insert into public.audit_events(person_id,application_id,actor_user_id,action,details) values(v_old.person_id,v_old.application_id,p_user_id,'reference_replaced',jsonb_build_object('old_request_id',v_old.id,'new_request_id',v_new));
  return jsonb_build_object('requestId',v_new,'recipientName',trim(p_recipient_name),'recipientEmail',v_email,'referenceType',v_type,'templateKey',app_private.reference_template_key(v_type),'token',v_token,'applicantName',coalesce(nullif(v_p.preferred_name,''),nullif(v_p.legal_name,''),'Applicant'));
end;
$$;
revoke execute on function public.server_replace_reference(uuid,uuid,text,text,text,text,text,text) from public,anon,authenticated;
grant execute on function public.server_replace_reference(uuid,uuid,text,text,text,text,text,text) to service_role;

create or replace function public.server_reference_public_context(p_token text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare v_r public.reference_requests%rowtype; v_t public.reference_request_tokens%rowtype; v_p public.people%rowtype;
begin
  select t.* into v_t from public.reference_request_tokens t where t.token_hash=app_private.reference_token_hash(p_token);
  if v_t.reference_request_id is null or v_t.revoked_at is not null or v_t.expires_at<=now() then return null; end if;
  select * into v_r from public.reference_requests where id=v_t.reference_request_id;
  if v_r.id is null or v_r.status in ('submitted','replaced','cancelled','expired') then return null; end if;
  if v_r.expires_at is not null and v_r.expires_at<=now() then update public.reference_requests set status='expired',updated_at=now() where id=v_r.id; update public.reference_request_tokens set revoked_at=now() where reference_request_id=v_r.id; return null; end if;
  if v_r.opened_at is null then update public.reference_requests set opened_at=now(),status=case when status in ('queued','sent','delivered','delivery_failed') then 'opened' else status end,updated_at=now() where id=v_r.id; end if;
  select * into v_p from public.people where id=v_r.person_id;
  return jsonb_build_object('requestId',v_r.id,'applicantName',coalesce(nullif(v_p.preferred_name,''),nullif(v_p.legal_name,''),'Applicant'),'recipientName',v_r.recipient_name,'referenceType',v_r.reference_type,'templateKey',app_private.reference_template_key(v_r.reference_type),'expiresAt',v_t.expires_at);
end;
$$;
revoke execute on function public.server_reference_public_context(text) from public,anon,authenticated;
grant execute on function public.server_reference_public_context(text) to service_role;

create or replace function public.server_submit_reference(p_token text,p_answers jsonb,p_flags jsonb default '{}'::jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare v_t public.reference_request_tokens%rowtype; v_r public.reference_requests%rowtype; v_s public.reference_sets%rowtype; v_p public.people%rowtype; v_core int; v_denom_ok boolean; v_complete boolean; v_total_required int; v_total_submitted int;
begin
  if jsonb_typeof(p_answers)<>'object' then raise exception 'Reference answers must be an object'; end if;
  select * into v_t from public.reference_request_tokens where token_hash=app_private.reference_token_hash(p_token) for update;
  if v_t.reference_request_id is null or v_t.revoked_at is not null or v_t.expires_at<=now() then raise exception 'This reference link is no longer valid'; end if;
  select * into v_r from public.reference_requests where id=v_t.reference_request_id for update;
  if v_r.status in ('submitted','replaced','cancelled','expired') then raise exception 'This reference link is no longer valid'; end if;
  insert into public.reference_submissions(reference_request_id,application_id,person_id,region_id,district_id,template_key,template_version,answers,flags) values(v_r.id,v_r.application_id,v_r.person_id,v_r.region_id,v_r.district_id,app_private.reference_template_key(v_r.reference_type),1,p_answers,coalesce(p_flags,'{}'::jsonb));
  update public.reference_requests set status='submitted',submitted_at=now(),updated_at=now() where id=v_r.id; update public.reference_request_tokens set revoked_at=now() where reference_request_id=v_r.id;
  select * into v_s from public.reference_sets where id=v_r.reference_set_id for update;
  select count(*) into v_core from public.reference_requests where reference_set_id=v_s.id and not is_supplemental and status='submitted';
  select exists(select 1 from public.reference_requests where reference_set_id=v_s.id and is_supplemental and reference_type='denomination' and status='submitted') into v_denom_ok;
  v_complete := v_core>=3 and (not v_s.denomination_required or v_denom_ok);
  if v_complete then update public.reference_sets set status='completed',completed_at=now(),updated_at=now() where id=v_s.id; end if;
  select * into v_p from public.people where id=v_r.person_id;
  v_total_required:=3+case when v_s.denomination_required then 1 else 0 end;
  select count(*) into v_total_submitted from public.reference_requests where reference_set_id=v_s.id and status='submitted';
  insert into public.audit_events(person_id,application_id,action,details) values(v_r.person_id,v_r.application_id,'reference_submitted',jsonb_build_object('request_id',v_r.id,'reference_type',v_r.reference_type,'reference_set_complete',v_complete));
  return jsonb_build_object('requestId',v_r.id,'referenceName',v_r.recipient_name,'applicantName',coalesce(nullif(v_p.preferred_name,''),nullif(v_p.legal_name,''),'Applicant'),'applicantEmail',v_p.email,'submittedCount',v_total_submitted,'requiredCount',v_total_required,'referenceSetComplete',v_complete);
end;
$$;
revoke execute on function public.server_submit_reference(text,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.server_submit_reference(text,jsonb,jsonb) to service_role;

create or replace function public.server_process_resend_reference_event(p_provider_event_id text,p_provider_message_id text,p_event_type text,p_occurred_at timestamptz,p_payload_summary jsonb default '{}'::jsonb)
returns void language plpgsql security invoker set search_path='' as $$
declare v_r public.reference_requests%rowtype; v_status text;
begin
  select * into v_r from public.reference_requests where provider_message_id=p_provider_message_id order by updated_at desc limit 1;
  if v_r.id is null then return; end if;
  insert into public.reference_delivery_events(reference_request_id,provider,provider_event_id,event_type,occurred_at,payload_summary) values(v_r.id,'resend',p_provider_event_id,p_event_type,coalesce(p_occurred_at,now()),coalesce(p_payload_summary,'{}'::jsonb)) on conflict(provider,provider_event_id) do nothing;
  if p_event_type='email.delivered' then v_status:='delivered'; elsif p_event_type='email.opened' then v_status:='opened'; elsif p_event_type in ('email.bounced','email.failed','email.suppressed','email.complained') then v_status:='delivery_failed'; else v_status:=null; end if;
  if v_status is not null and v_r.status<>'submitted' then update public.reference_requests set status=v_status,delivered_at=case when v_status='delivered' then coalesce(delivered_at,p_occurred_at,now()) else delivered_at end,opened_at=case when v_status='opened' then coalesce(opened_at,p_occurred_at,now()) else opened_at end,updated_at=now() where id=v_r.id; end if;
  update public.email_delivery_log set status=replace(p_event_type,'email.',''),last_event_at=coalesce(p_occurred_at,now()),updated_at=now() where provider_message_id=p_provider_message_id;
end;
$$;
revoke execute on function public.server_process_resend_reference_event(text,text,text,timestamptz,jsonb) from public,anon,authenticated;
grant execute on function public.server_process_resend_reference_event(text,text,text,timestamptz,jsonb) to service_role;

create or replace function public.server_due_reference_reminders(p_limit int default 50)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare v_row public.reference_requests%rowtype; v_p public.people%rowtype; v_token text; v_items jsonb:='[]'::jsonb;
begin
  for v_row in select * from public.reference_requests r where r.status in ('sent','delivered','opened','delivery_failed') and r.reminder_count<2 and ((r.reminder_count=0 and r.sent_at<=now()-interval '4 days') or (r.reminder_count=1 and r.sent_at<=now()-interval '8 days')) and (r.last_reminder_at is null or r.last_reminder_at<=now()-interval '24 hours') order by r.sent_at limit greatest(1,least(coalesce(p_limit,50),100)) loop
    select * into v_p from public.people where id=v_row.person_id; v_token:=encode(extensions.gen_random_bytes(32),'hex');
    insert into public.reference_request_tokens(reference_request_id,token_hash,expires_at) values(v_row.id,app_private.reference_token_hash(v_token),now()+interval '21 days') on conflict(reference_request_id) do update set token_hash=excluded.token_hash,created_at=now(),expires_at=excluded.expires_at,revoked_at=null;
    update public.reference_requests set expires_at=now()+interval '21 days',updated_at=now() where id=v_row.id;
    v_items:=v_items||jsonb_build_array(jsonb_build_object('requestId',v_row.id,'recipientName',v_row.recipient_name,'recipientEmail',v_row.recipient_email,'referenceType',v_row.reference_type,'templateKey',app_private.reference_template_key(v_row.reference_type),'token',v_token,'applicantName',coalesce(nullif(v_p.preferred_name,''),nullif(v_p.legal_name,''),'Applicant')));
  end loop;
  return v_items;
end;
$$;
revoke execute on function public.server_due_reference_reminders(int) from public,anon,authenticated;
grant execute on function public.server_due_reference_reminders(int) to service_role;

create or replace function public.current_staff_reference_queue()
returns jsonb language sql stable security invoker set search_path='' as $$
  select case when not exists(select 1 from public.role_assignments ra where ra.user_id=(select auth.uid()) and ra.starts_at<=current_date and (ra.ends_at is null or ra.ends_at>=current_date) and ra.role_key in ('national_administrator','credentialing_manager','red','regional_administrator','district_director','interview_coordinator')) then '[]'::jsonb else coalesce((
    select jsonb_agg(jsonb_build_object('requestId',r.id,'applicationId',r.application_id,'displayId',a.display_id,'applicantName',coalesce(nullif(p.preferred_name,''),nullif(p.legal_name,''),'Applicant'),'referenceType',r.reference_type,'recipientName',r.recipient_name,'recipientEmail',r.recipient_email,'status',r.status,'sentAt',r.sent_at,'submittedAt',r.submitted_at,'answers',s.answers,'flags',s.flags) order by coalesce(r.submitted_at,r.sent_at,r.created_at) desc)
    from public.reference_requests r join public.credential_applications a on a.id=r.application_id join public.people p on p.id=r.person_id left join public.reference_submissions s on s.reference_request_id=r.id where r.status not in ('draft','replaced','cancelled')
  ),'[]'::jsonb) end;
$$;
revoke execute on function public.current_staff_reference_queue() from public,anon;
grant execute on function public.current_staff_reference_queue() to authenticated;
