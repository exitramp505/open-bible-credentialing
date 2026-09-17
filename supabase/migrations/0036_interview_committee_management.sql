-- Chunk 3: credential interview committee management.
-- Staff assigns a leader against the current frozen pre-interview packet.
-- The leader uses a narrow, token-scoped setup flow to assemble a compliant committee.

create table if not exists app_private.interview_committees (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.credential_applications(id) on delete cascade,
  person_id uuid not null references public.people(id) on delete cascade,
  region_id uuid references public.regions(id),
  packet_id uuid not null references app_private.credential_packets(id),
  status text not null default 'draft' check (status in ('draft','ready','in_progress','completed','cancelled')),
  created_by uuid not null references public.user_accounts(id),
  updated_by uuid references public.user_accounts(id),
  ready_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists interview_committees_one_active_application_idx
  on app_private.interview_committees(application_id)
  where status <> 'cancelled';
create index if not exists interview_committees_person_idx on app_private.interview_committees(person_id);
create index if not exists interview_committees_region_idx on app_private.interview_committees(region_id);
create index if not exists interview_committees_packet_idx on app_private.interview_committees(packet_id);
create index if not exists interview_committees_created_by_idx on app_private.interview_committees(created_by);
create index if not exists interview_committees_updated_by_idx on app_private.interview_committees(updated_by);

create table if not exists app_private.interview_committee_members (
  id uuid primary key default gen_random_uuid(),
  committee_id uuid not null references app_private.interview_committees(id) on delete cascade,
  linked_user_id uuid references public.user_accounts(id),
  name text not null,
  email text not null,
  phone text,
  is_leader boolean not null default false,
  is_regional_board_member boolean not null default false,
  is_open_bible_credentialed_minister boolean not null default false,
  is_local_or_applicant_church boolean not null default false,
  additional_role_label text,
  qualification_note text,
  status text not null default 'active' check (status in ('active','removed')),
  added_via text not null default 'staff' check (added_via in ('staff','leader')),
  created_by_user_id uuid references public.user_accounts(id),
  created_by_member_id uuid references app_private.interview_committee_members(id),
  removed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (length(trim(name)) > 0),
  check (position('@' in email) > 1)
);

create unique index if not exists interview_committee_active_email_idx
  on app_private.interview_committee_members(committee_id,lower(email))
  where status='active';
create unique index if not exists interview_committee_one_leader_idx
  on app_private.interview_committee_members(committee_id)
  where status='active' and is_leader;
create index if not exists interview_committee_members_linked_user_idx on app_private.interview_committee_members(linked_user_id);
create index if not exists interview_committee_members_created_by_user_idx on app_private.interview_committee_members(created_by_user_id);
create index if not exists interview_committee_members_created_by_member_idx on app_private.interview_committee_members(created_by_member_id);

create table if not exists app_private.interview_committee_access_tokens (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references app_private.interview_committee_members(id) on delete cascade,
  token_hash bytea not null unique,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  last_accessed_at timestamptz,
  created_via text not null check (created_via in ('staff','leader')),
  created_by_user_id uuid references public.user_accounts(id),
  created_by_member_id uuid references app_private.interview_committee_members(id),
  created_at timestamptz not null default now()
);

create index if not exists interview_committee_access_member_idx on app_private.interview_committee_access_tokens(member_id);
create index if not exists interview_committee_access_created_by_user_idx on app_private.interview_committee_access_tokens(created_by_user_id);
create index if not exists interview_committee_access_created_by_member_idx on app_private.interview_committee_access_tokens(created_by_member_id);
create index if not exists interview_committee_access_expiry_idx on app_private.interview_committee_access_tokens(expires_at) where revoked_at is null;

create table if not exists app_private.interview_committee_events (
  id uuid primary key default gen_random_uuid(),
  committee_id uuid not null references app_private.interview_committees(id) on delete cascade,
  member_id uuid references app_private.interview_committee_members(id),
  actor_user_id uuid references public.user_accounts(id),
  actor_member_id uuid references app_private.interview_committee_members(id),
  action text not null,
  details jsonb not null default '{}'::jsonb,
  occurred_at timestamptz not null default now()
);

create index if not exists interview_committee_events_committee_idx on app_private.interview_committee_events(committee_id,occurred_at desc);
create index if not exists interview_committee_events_member_idx on app_private.interview_committee_events(member_id);
create index if not exists interview_committee_events_actor_user_idx on app_private.interview_committee_events(actor_user_id);
create index if not exists interview_committee_events_actor_member_idx on app_private.interview_committee_events(actor_member_id);

revoke all on app_private.interview_committees from public,anon,authenticated;
revoke all on app_private.interview_committee_members from public,anon,authenticated;
revoke all on app_private.interview_committee_access_tokens from public,anon,authenticated;
revoke all on app_private.interview_committee_events from public,anon,authenticated;
grant select,insert,update,delete on app_private.interview_committees to service_role;
grant select,insert,update,delete on app_private.interview_committee_members to service_role;
grant select,insert,update,delete on app_private.interview_committee_access_tokens to service_role;
grant select,insert,update,delete on app_private.interview_committee_events to service_role;

create or replace function app_private.staff_can_manage_interview_committee(p_application_id uuid)
returns boolean
language sql stable security definer set search_path=''
as $$
  with target as (
    select coalesce(a.region_id,a.suggested_region_id) region_id
    from public.credential_applications a where a.id=p_application_id
  )
  select app_private.current_staff_can_view_application(p_application_id)
    and exists(select 1 from target)
    and (
      app_private.user_is_national_admin()
      or exists(select 1 from target t where app_private.user_has_role('credentialing_manager',t.region_id))
      or exists(select 1 from target t where app_private.user_has_role('regional_administrator',t.region_id))
      or exists(select 1 from target t where app_private.user_has_role('red',t.region_id))
      or exists(select 1 from target t where app_private.user_has_role('interview_coordinator',t.region_id))
    );
$$;

create or replace function app_private.interview_committee_validation(p_committee_id uuid)
returns jsonb
language plpgsql stable security definer set search_path=''
as $$
declare
  v_committee app_private.interview_committees%rowtype;
  v_total integer := 0;
  v_leaders integer := 0;
  v_board integer := 0;
  v_local_ministers integer := 0;
  v_packet_ready boolean := false;
  v_packet_current boolean := false;
  v_reasons jsonb := '[]'::jsonb;
  v_valid boolean;
begin
  select * into v_committee from app_private.interview_committees where id=p_committee_id;
  if v_committee.id is null then return jsonb_build_object('valid',false,'reasons',jsonb_build_array('Committee not found')); end if;

  select count(*),
         count(*) filter(where is_leader),
         count(*) filter(where is_regional_board_member),
         count(*) filter(where is_open_bible_credentialed_minister and is_local_or_applicant_church)
    into v_total,v_leaders,v_board,v_local_ministers
  from app_private.interview_committee_members
  where committee_id=p_committee_id and status='active';

  select coalesce(cp.ready,false), cp.status='frozen'
    into v_packet_ready,v_packet_current
  from app_private.credential_packets cp where cp.id=v_committee.packet_id and cp.packet_type='pre_interview';
  v_packet_ready:=coalesce(v_packet_ready,false); v_packet_current:=coalesce(v_packet_current,false);

  if v_total < 3 then v_reasons:=v_reasons || jsonb_build_array('At least three active committee members are required.'); end if;
  if v_leaders <> 1 then v_reasons:=v_reasons || jsonb_build_array('Exactly one interview leader is required.'); end if;
  if v_board < 2 then v_reasons:=v_reasons || jsonb_build_array('At least two Regional Board members are required.'); end if;
  if v_local_ministers < 1 then v_reasons:=v_reasons || jsonb_build_array('At least one Open Bible credentialed minister from the applicant church or local area is required.'); end if;
  if not v_packet_ready then v_reasons:=v_reasons || jsonb_build_array('The attached interview packet is not interview-ready.'); end if;
  if not v_packet_current then v_reasons:=v_reasons || jsonb_build_array('The attached interview packet has been superseded and must be refreshed.'); end if;

  v_valid:=jsonb_array_length(v_reasons)=0;
  return jsonb_build_object(
    'valid',v_valid,'totalMembers',v_total,'leaderCount',v_leaders,
    'regionalBoardMembers',v_board,'localCredentialedMinisters',v_local_ministers,
    'packetReady',v_packet_ready,'packetCurrent',v_packet_current,'reasons',v_reasons,
    'requirements',jsonb_build_array(
      jsonb_build_object('key','leader','label','One interview leader','complete',v_leaders=1),
      jsonb_build_object('key','board','label','At least two Regional Board members','complete',v_board>=2,'count',v_board),
      jsonb_build_object('key','local_minister','label','At least one Open Bible credentialed minister from the applicant church or local area','complete',v_local_ministers>=1,'count',v_local_ministers),
      jsonb_build_object('key','minimum_size','label','At least three distinct committee members','complete',v_total>=3,'count',v_total),
      jsonb_build_object('key','packet','label','Current interview-ready packet attached','complete',v_packet_ready and v_packet_current)
    )
  );
end;
$$;

create or replace function app_private.interview_committee_members_json(p_committee_id uuid)
returns jsonb
language sql stable security definer set search_path=''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'memberId',m.id,'name',m.name,'email',m.email,'phone',m.phone,'isLeader',m.is_leader,
    'isRegionalBoardMember',m.is_regional_board_member,
    'isOpenBibleCredentialedMinister',m.is_open_bible_credentialed_minister,
    'isLocalOrApplicantChurch',m.is_local_or_applicant_church,
    'additionalRoleLabel',m.additional_role_label,'qualificationNote',m.qualification_note,
    'linkedUserId',m.linked_user_id,'status',m.status,'addedVia',m.added_via,'createdAt',m.created_at,
    'accessActive',exists(select 1 from app_private.interview_committee_access_tokens t where t.member_id=m.id and t.revoked_at is null and t.expires_at>now()),
    'accessExpiresAt',(select max(t.expires_at) from app_private.interview_committee_access_tokens t where t.member_id=m.id and t.revoked_at is null and t.expires_at>now())
  ) order by m.is_leader desc,m.created_at),'[]'::jsonb)
  from app_private.interview_committee_members m where m.committee_id=p_committee_id and m.status='active';
$$;

create or replace function app_private.current_interview_committee_for_application(p_application_id uuid)
returns app_private.interview_committees
language sql stable security definer set search_path=''
as $$
  select c from app_private.interview_committees c
  where c.application_id=p_application_id and c.status<>'cancelled'
  order by c.created_at desc limit 1;
$$;

create or replace function app_private.issue_interview_committee_access(
  p_member_id uuid,
  p_created_via text,
  p_actor_user_id uuid default null,
  p_actor_member_id uuid default null
)
returns jsonb
language plpgsql security definer set search_path=''
as $$
declare
  v_member app_private.interview_committee_members%rowtype;
  v_committee app_private.interview_committees%rowtype;
  v_token text;
  v_days integer;
  v_expires timestamptz;
begin
  select * into v_member from app_private.interview_committee_members where id=p_member_id and status='active';
  if v_member.id is null then raise exception 'Committee member not found'; end if;
  select * into v_committee from app_private.interview_committees where id=v_member.committee_id;
  if v_committee.status in ('completed','cancelled') then raise exception 'Committee access is closed'; end if;
  if not v_member.is_leader and v_committee.status not in ('ready','in_progress') then raise exception 'Participant access can only be issued after the committee is ready'; end if;
  if p_created_via not in ('staff','leader') then raise exception 'Invalid access source'; end if;

  update app_private.interview_committee_access_tokens set revoked_at=now()
  where member_id=v_member.id and revoked_at is null;

  v_token:=encode(extensions.gen_random_bytes(32),'hex');
  v_days:=case when v_member.is_leader then 30 else 14 end;
  v_expires:=now()+make_interval(days=>v_days);
  insert into app_private.interview_committee_access_tokens(member_id,token_hash,expires_at,created_via,created_by_user_id,created_by_member_id)
  values(v_member.id,extensions.digest(v_token,'sha256'),v_expires,p_created_via,p_actor_user_id,p_actor_member_id);
  insert into app_private.interview_committee_events(committee_id,member_id,actor_user_id,actor_member_id,action,details)
  values(v_member.committee_id,v_member.id,p_actor_user_id,p_actor_member_id,'access_issued',jsonb_build_object('expiresAt',v_expires,'via',p_created_via));
  return jsonb_build_object('memberId',v_member.id,'token',v_token,'expiresAt',v_expires,'isLeader',v_member.is_leader);
end;
$$;

create or replace function app_private.lookup_interview_committee_token(p_token text)
returns jsonb
language plpgsql security definer set search_path=''
as $$
declare
  v_token app_private.interview_committee_access_tokens%rowtype;
  v_member app_private.interview_committee_members%rowtype;
  v_committee app_private.interview_committees%rowtype;
begin
  if length(coalesce(p_token,'')) < 40 then raise exception 'Invalid committee access link'; end if;
  select * into v_token from app_private.interview_committee_access_tokens
  where token_hash=extensions.digest(p_token,'sha256') and revoked_at is null and expires_at>now()
  order by created_at desc limit 1;
  if v_token.id is null then raise exception 'This committee access link is invalid, expired, or revoked'; end if;
  select * into v_member from app_private.interview_committee_members where id=v_token.member_id and status='active';
  if v_member.id is null then raise exception 'Committee membership is no longer active'; end if;
  select * into v_committee from app_private.interview_committees where id=v_member.committee_id;
  if v_committee.id is null or v_committee.status in ('completed','cancelled') then raise exception 'Committee access is closed'; end if;
  update app_private.interview_committee_access_tokens set last_accessed_at=now() where id=v_token.id;
  return jsonb_build_object('tokenId',v_token.id,'memberId',v_member.id,'committeeId',v_committee.id,'isLeader',v_member.is_leader,'expiresAt',v_token.expires_at);
end;
$$;

create or replace function app_private.reopen_interview_committee_after_change(p_committee_id uuid,p_actor_member_id uuid default null,p_actor_user_id uuid default null,p_reason text default 'committee_changed')
returns void
language plpgsql security definer set search_path=''
as $$
begin
  update app_private.interview_committees set status='draft',ready_at=null,updated_by=p_actor_user_id,updated_at=now()
  where id=p_committee_id and status='ready';
  update app_private.interview_committee_access_tokens t set revoked_at=now()
  where t.revoked_at is null and t.member_id in (
    select m.id from app_private.interview_committee_members m where m.committee_id=p_committee_id and not m.is_leader
  );
  insert into app_private.interview_committee_events(committee_id,actor_user_id,actor_member_id,action,details)
  values(p_committee_id,p_actor_user_id,p_actor_member_id,'committee_reopened',jsonb_build_object('reason',p_reason));
end;
$$;

create or replace function app_private.staff_interview_committee_context(p_application_id uuid)
returns jsonb
language plpgsql stable security definer set search_path=''
as $$
declare
  v_committee app_private.interview_committees%rowtype;
  v_packet app_private.credential_packets%rowtype;
  v_latest app_private.credential_packets%rowtype;
  v_can_manage boolean;
begin
  if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
  if not app_private.current_staff_can_view_application(p_application_id) then raise exception 'Not authorized for this applicant'; end if;
  v_can_manage:=app_private.staff_can_manage_interview_committee(p_application_id);
  select * into v_committee from app_private.interview_committees where application_id=p_application_id and status<>'cancelled' order by created_at desc limit 1;
  select * into v_latest from app_private.credential_packets where application_id=p_application_id and packet_type='pre_interview' and ready and status='frozen' order by version desc limit 1;
  if v_committee.id is null then
    return jsonb_build_object('canManage',v_can_manage,'committee',null,'validation',null,'members','[]'::jsonb,
      'latestReadyPacket',case when v_latest.id is null then null else jsonb_build_object('packetId',v_latest.id,'version',v_latest.version,'createdAt',v_latest.created_at) end);
  end if;
  select * into v_packet from app_private.credential_packets where id=v_committee.packet_id;
  return jsonb_build_object(
    'canManage',v_can_manage,
    'committee',jsonb_build_object('committeeId',v_committee.id,'applicationId',v_committee.application_id,'status',v_committee.status,'packetId',v_committee.packet_id,
      'packetVersion',v_packet.version,'packetStatus',v_packet.status,'packetReady',v_packet.ready,'createdAt',v_committee.created_at,'readyAt',v_committee.ready_at),
    'validation',app_private.interview_committee_validation(v_committee.id),
    'members',app_private.interview_committee_members_json(v_committee.id),
    'latestReadyPacket',case when v_latest.id is null then null else jsonb_build_object('packetId',v_latest.id,'version',v_latest.version,'createdAt',v_latest.created_at) end
  );
end;
$$;

create or replace function app_private.staff_create_interview_committee(
  p_application_id uuid,
  p_leader_name text,
  p_leader_email text,
  p_leader_phone text default null,
  p_is_regional_board_member boolean default false,
  p_is_open_bible_credentialed_minister boolean default true,
  p_is_local_or_applicant_church boolean default false,
  p_qualification_note text default null
)
returns jsonb
language plpgsql security definer set search_path=''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_app public.credential_applications%rowtype;
  v_packet app_private.credential_packets%rowtype;
  v_committee app_private.interview_committees%rowtype;
  v_member app_private.interview_committee_members%rowtype;
  v_linked_user uuid;
  v_access jsonb;
begin
  if v_actor is null then raise exception 'Authentication required'; end if;
  if not app_private.staff_can_manage_interview_committee(p_application_id) then raise exception 'Your role cannot create an interview committee for this applicant'; end if;
  if nullif(trim(coalesce(p_leader_name,'')),'') is null then raise exception 'Enter the interview leader name'; end if;
  if nullif(trim(coalesce(p_leader_email,'')),'') is null or position('@' in p_leader_email)<=1 then raise exception 'Enter a valid interview leader email'; end if;
  if exists(select 1 from app_private.interview_committees where application_id=p_application_id and status<>'cancelled') then raise exception 'An active interview committee already exists for this applicant'; end if;
  select * into v_app from public.credential_applications where id=p_application_id;
  if v_app.id is null then raise exception 'Applicant not found'; end if;
  select * into v_packet from app_private.credential_packets where application_id=p_application_id and packet_type='pre_interview' and ready and status='frozen' order by version desc limit 1;
  if v_packet.id is null then raise exception 'Build an interview-ready frozen packet before creating the committee'; end if;
  select ua.id into v_linked_user from public.user_accounts ua where lower(ua.email)=lower(trim(p_leader_email)) and ua.status='active' limit 1;

  insert into app_private.interview_committees(application_id,person_id,region_id,packet_id,status,created_by,updated_by)
  values(v_app.id,v_app.person_id,coalesce(v_app.region_id,v_app.suggested_region_id),v_packet.id,'draft',v_actor,v_actor)
  returning * into v_committee;
  insert into app_private.interview_committee_members(committee_id,linked_user_id,name,email,phone,is_leader,is_regional_board_member,is_open_bible_credentialed_minister,is_local_or_applicant_church,qualification_note,added_via,created_by_user_id)
  values(v_committee.id,v_linked_user,trim(p_leader_name),lower(trim(p_leader_email)),nullif(trim(coalesce(p_leader_phone,'')),''),true,p_is_regional_board_member,p_is_open_bible_credentialed_minister,p_is_local_or_applicant_church,nullif(trim(coalesce(p_qualification_note,'')),''),'staff',v_actor)
  returning * into v_member;
  if v_linked_user is not null then update public.credential_applications set interview_coordinator_user_id=v_linked_user,updated_at=now() where id=v_app.id; end if;
  insert into app_private.interview_committee_events(committee_id,member_id,actor_user_id,action,details)
  values(v_committee.id,v_member.id,v_actor,'committee_created',jsonb_build_object('packetId',v_packet.id,'packetVersion',v_packet.version));
  insert into public.audit_events(person_id,application_id,actor_user_id,action,details)
  values(v_app.person_id,v_app.id,v_actor,'interview_committee_created',jsonb_build_object('committeeId',v_committee.id,'packetId',v_packet.id,'packetVersion',v_packet.version,'leaderMemberId',v_member.id));
  v_access:=app_private.issue_interview_committee_access(v_member.id,'staff',v_actor,null);
  return jsonb_build_object('context',app_private.staff_interview_committee_context(p_application_id),'leaderAccess',v_access);
end;
$$;

create or replace function app_private.staff_refresh_interview_committee_packet(p_application_id uuid)
returns jsonb
language plpgsql security definer set search_path=''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_committee app_private.interview_committees%rowtype;
  v_packet app_private.credential_packets%rowtype;
begin
  if v_actor is null then raise exception 'Authentication required'; end if;
  if not app_private.staff_can_manage_interview_committee(p_application_id) then raise exception 'Your role cannot update this committee'; end if;
  select * into v_committee from app_private.interview_committees where application_id=p_application_id and status<>'cancelled' order by created_at desc limit 1 for update;
  if v_committee.id is null then raise exception 'No active interview committee exists'; end if;
  if v_committee.status in ('in_progress','completed') then raise exception 'The interview packet cannot be changed after the interview begins'; end if;
  select * into v_packet from app_private.credential_packets where application_id=p_application_id and packet_type='pre_interview' and ready and status='frozen' order by version desc limit 1;
  if v_packet.id is null then raise exception 'No current interview-ready packet is available'; end if;
  if v_packet.id=v_committee.packet_id then return app_private.staff_interview_committee_context(p_application_id); end if;
  update app_private.interview_committees set packet_id=v_packet.id,status='draft',ready_at=null,updated_by=v_actor,updated_at=now() where id=v_committee.id;
  update app_private.interview_committee_access_tokens t set revoked_at=now() where t.revoked_at is null and t.member_id in (select m.id from app_private.interview_committee_members m where m.committee_id=v_committee.id and not m.is_leader);
  insert into app_private.interview_committee_events(committee_id,actor_user_id,action,details) values(v_committee.id,v_actor,'packet_refreshed',jsonb_build_object('packetId',v_packet.id,'packetVersion',v_packet.version));
  return app_private.staff_interview_committee_context(p_application_id);
end;
$$;

create or replace function app_private.staff_issue_interview_committee_access(p_application_id uuid,p_member_id uuid)
returns jsonb
language plpgsql security definer set search_path=''
as $$
declare v_actor uuid := (select auth.uid()); v_member app_private.interview_committee_members%rowtype;
begin
  if v_actor is null then raise exception 'Authentication required'; end if;
  if not app_private.staff_can_manage_interview_committee(p_application_id) then raise exception 'Your role cannot issue committee access'; end if;
  select m.* into v_member from app_private.interview_committee_members m join app_private.interview_committees c on c.id=m.committee_id where m.id=p_member_id and c.application_id=p_application_id and m.status='active';
  if v_member.id is null then raise exception 'Committee member not found'; end if;
  return app_private.issue_interview_committee_access(v_member.id,'staff',v_actor,null);
end;
$$;

create or replace function app_private.staff_revoke_interview_committee_access(p_application_id uuid,p_member_id uuid)
returns jsonb
language plpgsql security definer set search_path=''
as $$
declare v_actor uuid := (select auth.uid()); v_committee_id uuid;
begin
  if v_actor is null then raise exception 'Authentication required'; end if;
  if not app_private.staff_can_manage_interview_committee(p_application_id) then raise exception 'Your role cannot revoke committee access'; end if;
  select m.committee_id into v_committee_id from app_private.interview_committee_members m join app_private.interview_committees c on c.id=m.committee_id where m.id=p_member_id and c.application_id=p_application_id and m.status='active';
  if v_committee_id is null then raise exception 'Committee member not found'; end if;
  update app_private.interview_committee_access_tokens set revoked_at=now() where member_id=p_member_id and revoked_at is null;
  insert into app_private.interview_committee_events(committee_id,member_id,actor_user_id,action) values(v_committee_id,p_member_id,v_actor,'access_revoked');
  return app_private.staff_interview_committee_context(p_application_id);
end;
$$;

create or replace function app_private.staff_mark_interview_committee_ready(p_application_id uuid)
returns jsonb
language plpgsql security definer set search_path=''
as $$
declare v_actor uuid := (select auth.uid()); v_committee app_private.interview_committees%rowtype; v_validation jsonb;
begin
  if v_actor is null then raise exception 'Authentication required'; end if;
  if not app_private.staff_can_manage_interview_committee(p_application_id) then raise exception 'Your role cannot approve this committee roster'; end if;
  select * into v_committee from app_private.interview_committees where application_id=p_application_id and status<>'cancelled' order by created_at desc limit 1 for update;
  if v_committee.id is null then raise exception 'No active interview committee exists'; end if;
  if v_committee.status not in ('draft','ready') then raise exception 'This committee cannot be marked ready in its current state'; end if;
  v_validation:=app_private.interview_committee_validation(v_committee.id);
  if not coalesce((v_validation->>'valid')::boolean,false) then raise exception 'Committee requirements are not yet satisfied'; end if;
  update app_private.interview_committees set status='ready',ready_at=coalesce(ready_at,now()),updated_by=v_actor,updated_at=now() where id=v_committee.id;
  insert into app_private.interview_committee_events(committee_id,actor_user_id,action,details) values(v_committee.id,v_actor,'committee_ready',v_validation);
  insert into public.audit_events(person_id,application_id,actor_user_id,action,details) values(v_committee.person_id,v_committee.application_id,v_actor,'interview_committee_ready',jsonb_build_object('committeeId',v_committee.id));
  return app_private.staff_interview_committee_context(p_application_id);
end;
$$;

create or replace function app_private.staff_cancel_interview_committee(p_application_id uuid,p_note text default null)
returns jsonb
language plpgsql security definer set search_path=''
as $$
declare v_actor uuid := (select auth.uid()); v_committee app_private.interview_committees%rowtype;
begin
  if v_actor is null then raise exception 'Authentication required'; end if;
  if not app_private.staff_can_manage_interview_committee(p_application_id) then raise exception 'Your role cannot cancel this committee'; end if;
  select * into v_committee from app_private.interview_committees where application_id=p_application_id and status<>'cancelled' order by created_at desc limit 1 for update;
  if v_committee.id is null then raise exception 'No active interview committee exists'; end if;
  if v_committee.status in ('in_progress','completed') then raise exception 'This committee can no longer be cancelled from setup'; end if;
  update app_private.interview_committees set status='cancelled',cancelled_at=now(),updated_by=v_actor,updated_at=now() where id=v_committee.id;
  update app_private.interview_committee_access_tokens t set revoked_at=now() where t.revoked_at is null and t.member_id in (select m.id from app_private.interview_committee_members m where m.committee_id=v_committee.id);
  insert into app_private.interview_committee_events(committee_id,actor_user_id,action,details) values(v_committee.id,v_actor,'committee_cancelled',jsonb_build_object('note',nullif(trim(coalesce(p_note,'')),'')));
  return app_private.staff_interview_committee_context(p_application_id);
end;
$$;

-- Service-only token-scoped committee portal functions. The browser reaches these through a Netlify function;
-- anon never receives direct database EXECUTE rights on them.
create or replace function app_private.server_interview_committee_context(p_token text)
returns jsonb
language plpgsql security definer set search_path=''
as $$
declare v_access jsonb; v_member app_private.interview_committee_members%rowtype; v_committee app_private.interview_committees%rowtype; v_packet app_private.credential_packets%rowtype;
begin
  v_access:=app_private.lookup_interview_committee_token(p_token);
  select * into v_member from app_private.interview_committee_members where id=(v_access->>'memberId')::uuid;
  select * into v_committee from app_private.interview_committees where id=v_member.committee_id;
  select * into v_packet from app_private.credential_packets where id=v_committee.packet_id;
  return jsonb_build_object(
    'member',jsonb_build_object('memberId',v_member.id,'name',v_member.name,'email',v_member.email,'isLeader',v_member.is_leader),
    'committee',jsonb_build_object('committeeId',v_committee.id,'status',v_committee.status,'packetVersion',v_packet.version,'packetStatus',v_packet.status,'readyAt',v_committee.ready_at),
    'validation',app_private.interview_committee_validation(v_committee.id),
    'members',app_private.interview_committee_members_json(v_committee.id),
    'packet',case when v_member.is_leader or v_committee.status in ('ready','in_progress') then jsonb_build_object('packetId',v_packet.id,'version',v_packet.version,'ready',v_packet.ready,'status',v_packet.status,'createdAt',v_packet.created_at,'snapshot',v_packet.snapshot) else null end,
    'expiresAt',v_access->>'expiresAt'
  );
end;
$$;

create or replace function app_private.server_leader_add_interview_committee_member(p_token text,p_payload jsonb)
returns jsonb
language plpgsql security definer set search_path=''
as $$
declare v_access jsonb; v_leader app_private.interview_committee_members%rowtype; v_committee app_private.interview_committees%rowtype; v_member app_private.interview_committee_members%rowtype; v_email text; v_linked uuid;
begin
  v_access:=app_private.lookup_interview_committee_token(p_token);
  select * into v_leader from app_private.interview_committee_members where id=(v_access->>'memberId')::uuid;
  if not v_leader.is_leader then raise exception 'Only the interview leader can manage the committee roster'; end if;
  select * into v_committee from app_private.interview_committees where id=v_leader.committee_id for update;
  if v_committee.status not in ('draft','ready') then raise exception 'The committee roster is locked'; end if;
  if nullif(trim(coalesce(p_payload->>'name','')),'') is null then raise exception 'Enter the committee member name'; end if;
  v_email:=lower(trim(coalesce(p_payload->>'email','')));
  if v_email='' or position('@' in v_email)<=1 then raise exception 'Enter a valid committee member email'; end if;
  if lower(v_leader.email)=v_email then raise exception 'The interview leader is already on the committee'; end if;
  select ua.id into v_linked from public.user_accounts ua where lower(ua.email)=v_email and ua.status='active' limit 1;
  perform app_private.reopen_interview_committee_after_change(v_committee.id,v_leader.id,null,'roster_changed');
  insert into app_private.interview_committee_members(committee_id,linked_user_id,name,email,phone,is_leader,is_regional_board_member,is_open_bible_credentialed_minister,is_local_or_applicant_church,additional_role_label,qualification_note,added_via,created_by_member_id)
  values(v_committee.id,v_linked,trim(p_payload->>'name'),v_email,nullif(trim(coalesce(p_payload->>'phone','')),''),false,
    coalesce((p_payload->>'isRegionalBoardMember')::boolean,false),coalesce((p_payload->>'isOpenBibleCredentialedMinister')::boolean,false),coalesce((p_payload->>'isLocalOrApplicantChurch')::boolean,false),
    nullif(trim(coalesce(p_payload->>'additionalRoleLabel','')),''),nullif(trim(coalesce(p_payload->>'qualificationNote','')),''),'leader',v_leader.id)
  returning * into v_member;
  insert into app_private.interview_committee_events(committee_id,member_id,actor_member_id,action) values(v_committee.id,v_member.id,v_leader.id,'member_added');
  return app_private.server_interview_committee_context(p_token);
end;
$$;

create or replace function app_private.server_leader_update_interview_committee_member(p_token text,p_member_id uuid,p_payload jsonb)
returns jsonb
language plpgsql security definer set search_path=''
as $$
declare v_access jsonb; v_leader app_private.interview_committee_members%rowtype; v_target app_private.interview_committee_members%rowtype; v_committee app_private.interview_committees%rowtype; v_email text;
begin
  v_access:=app_private.lookup_interview_committee_token(p_token);
  select * into v_leader from app_private.interview_committee_members where id=(v_access->>'memberId')::uuid;
  if not v_leader.is_leader then raise exception 'Only the interview leader can manage the committee roster'; end if;
  select * into v_target from app_private.interview_committee_members where id=p_member_id and committee_id=v_leader.committee_id and status='active';
  if v_target.id is null or v_target.is_leader then raise exception 'Committee member cannot be edited from this link'; end if;
  select * into v_committee from app_private.interview_committees where id=v_leader.committee_id for update;
  if v_committee.status not in ('draft','ready') then raise exception 'The committee roster is locked'; end if;
  if nullif(trim(coalesce(p_payload->>'name','')),'') is null then raise exception 'Enter the committee member name'; end if;
  v_email:=lower(trim(coalesce(p_payload->>'email','')));
  if v_email='' or position('@' in v_email)<=1 then raise exception 'Enter a valid committee member email'; end if;
  perform app_private.reopen_interview_committee_after_change(v_committee.id,v_leader.id,null,'roster_changed');
  update app_private.interview_committee_members set
    name=trim(p_payload->>'name'),email=v_email,phone=nullif(trim(coalesce(p_payload->>'phone','')),''),
    is_regional_board_member=coalesce((p_payload->>'isRegionalBoardMember')::boolean,false),
    is_open_bible_credentialed_minister=coalesce((p_payload->>'isOpenBibleCredentialedMinister')::boolean,false),
    is_local_or_applicant_church=coalesce((p_payload->>'isLocalOrApplicantChurch')::boolean,false),
    additional_role_label=nullif(trim(coalesce(p_payload->>'additionalRoleLabel','')),''),qualification_note=nullif(trim(coalesce(p_payload->>'qualificationNote','')),''),updated_at=now()
  where id=v_target.id;
  insert into app_private.interview_committee_events(committee_id,member_id,actor_member_id,action) values(v_committee.id,v_target.id,v_leader.id,'member_updated');
  return app_private.server_interview_committee_context(p_token);
end;
$$;

create or replace function app_private.server_leader_remove_interview_committee_member(p_token text,p_member_id uuid)
returns jsonb
language plpgsql security definer set search_path=''
as $$
declare v_access jsonb; v_leader app_private.interview_committee_members%rowtype; v_target app_private.interview_committee_members%rowtype; v_committee app_private.interview_committees%rowtype;
begin
  v_access:=app_private.lookup_interview_committee_token(p_token);
  select * into v_leader from app_private.interview_committee_members where id=(v_access->>'memberId')::uuid;
  if not v_leader.is_leader then raise exception 'Only the interview leader can manage the committee roster'; end if;
  select * into v_target from app_private.interview_committee_members where id=p_member_id and committee_id=v_leader.committee_id and status='active';
  if v_target.id is null or v_target.is_leader then raise exception 'Committee member cannot be removed from this link'; end if;
  select * into v_committee from app_private.interview_committees where id=v_leader.committee_id for update;
  if v_committee.status not in ('draft','ready') then raise exception 'The committee roster is locked'; end if;
  perform app_private.reopen_interview_committee_after_change(v_committee.id,v_leader.id,null,'roster_changed');
  update app_private.interview_committee_members set status='removed',removed_at=now(),updated_at=now() where id=v_target.id;
  update app_private.interview_committee_access_tokens set revoked_at=now() where member_id=v_target.id and revoked_at is null;
  insert into app_private.interview_committee_events(committee_id,member_id,actor_member_id,action) values(v_committee.id,v_target.id,v_leader.id,'member_removed');
  return app_private.server_interview_committee_context(p_token);
end;
$$;

create or replace function app_private.server_leader_mark_interview_committee_ready(p_token text)
returns jsonb
language plpgsql security definer set search_path=''
as $$
declare v_access jsonb; v_leader app_private.interview_committee_members%rowtype; v_committee app_private.interview_committees%rowtype; v_validation jsonb;
begin
  v_access:=app_private.lookup_interview_committee_token(p_token);
  select * into v_leader from app_private.interview_committee_members where id=(v_access->>'memberId')::uuid;
  if not v_leader.is_leader then raise exception 'Only the interview leader can confirm the committee roster'; end if;
  select * into v_committee from app_private.interview_committees where id=v_leader.committee_id for update;
  if v_committee.status not in ('draft','ready') then raise exception 'The committee cannot be changed in its current state'; end if;
  v_validation:=app_private.interview_committee_validation(v_committee.id);
  if not coalesce((v_validation->>'valid')::boolean,false) then raise exception 'Committee requirements are not yet satisfied'; end if;
  update app_private.interview_committees set status='ready',ready_at=coalesce(ready_at,now()),updated_at=now() where id=v_committee.id;
  insert into app_private.interview_committee_events(committee_id,actor_member_id,action,details) values(v_committee.id,v_leader.id,'committee_ready',v_validation);
  return app_private.server_interview_committee_context(p_token);
end;
$$;

create or replace function app_private.server_leader_issue_interview_committee_access(p_token text,p_member_id uuid)
returns jsonb
language plpgsql security definer set search_path=''
as $$
declare v_access jsonb; v_leader app_private.interview_committee_members%rowtype; v_target app_private.interview_committee_members%rowtype;
begin
  v_access:=app_private.lookup_interview_committee_token(p_token);
  select * into v_leader from app_private.interview_committee_members where id=(v_access->>'memberId')::uuid;
  if not v_leader.is_leader then raise exception 'Only the interview leader can issue participant access'; end if;
  select * into v_target from app_private.interview_committee_members where id=p_member_id and committee_id=v_leader.committee_id and status='active';
  if v_target.id is null or v_target.is_leader then raise exception 'Choose an active committee participant'; end if;
  return app_private.issue_interview_committee_access(v_target.id,'leader',null,v_leader.id);
end;
$$;

create or replace function app_private.server_interview_committee_document_access(p_token text,p_storage_path text)
returns jsonb
language plpgsql security definer set search_path=''
as $$
declare v_access jsonb; v_member app_private.interview_committee_members%rowtype; v_committee app_private.interview_committees%rowtype; v_packet app_private.credential_packets%rowtype; v_doc jsonb;
begin
  v_access:=app_private.lookup_interview_committee_token(p_token);
  select * into v_member from app_private.interview_committee_members where id=(v_access->>'memberId')::uuid;
  select * into v_committee from app_private.interview_committees where id=v_member.committee_id;
  if not v_member.is_leader and v_committee.status not in ('ready','in_progress') then raise exception 'Participant packet access is not active yet'; end if;
  select * into v_packet from app_private.credential_packets where id=v_committee.packet_id;
  select d.value into v_doc from jsonb_array_elements(coalesce(v_packet.snapshot->'documents','[]'::jsonb)) d where d.value->>'storagePath'=p_storage_path limit 1;
  if v_doc is null then raise exception 'Document is not part of this interview packet'; end if;
  return jsonb_build_object('storagePath',p_storage_path,'filename',coalesce(v_doc->>'filename','credential-document'),'bucket','credentialing-uploads');
end;
$$;

-- If the packet builder supersedes the packet currently attached to a committee,
-- force the committee back to draft and revoke participant access until staff refreshes it.
create or replace function app_private.reopen_committee_on_packet_superseded()
returns trigger
language plpgsql security definer set search_path=''
as $$
declare v_committee_id uuid;
begin
  if old.packet_type='pre_interview' and old.status='frozen' and new.status='superseded' then
    for v_committee_id in select c.id from app_private.interview_committees c where c.packet_id=new.id and c.status='ready' loop
      perform app_private.reopen_interview_committee_after_change(v_committee_id,null,null,'packet_superseded');
    end loop;
  end if;
  return new;
end;
$$;
drop trigger if exists trg_interview_packet_superseded_reopens_committee on app_private.credential_packets;
create trigger trg_interview_packet_superseded_reopens_committee
after update of status on app_private.credential_packets
for each row execute function app_private.reopen_committee_on_packet_superseded();

-- Authenticated staff API wrappers.
create or replace function public.current_staff_interview_committee(p_application_id uuid)
returns jsonb language sql stable set search_path=''
as $$ select app_private.staff_interview_committee_context(p_application_id); $$;
create or replace function public.create_staff_interview_committee(p_application_id uuid,p_leader_name text,p_leader_email text,p_leader_phone text default null,p_is_regional_board_member boolean default false,p_is_open_bible_credentialed_minister boolean default true,p_is_local_or_applicant_church boolean default false,p_qualification_note text default null)
returns jsonb language sql set search_path=''
as $$ select app_private.staff_create_interview_committee(p_application_id,p_leader_name,p_leader_email,p_leader_phone,p_is_regional_board_member,p_is_open_bible_credentialed_minister,p_is_local_or_applicant_church,p_qualification_note); $$;
create or replace function public.refresh_staff_interview_committee_packet(p_application_id uuid)
returns jsonb language sql set search_path=''
as $$ select app_private.staff_refresh_interview_committee_packet(p_application_id); $$;
create or replace function public.issue_staff_interview_committee_access(p_application_id uuid,p_member_id uuid)
returns jsonb language sql set search_path=''
as $$ select app_private.staff_issue_interview_committee_access(p_application_id,p_member_id); $$;
create or replace function public.revoke_staff_interview_committee_access(p_application_id uuid,p_member_id uuid)
returns jsonb language sql set search_path=''
as $$ select app_private.staff_revoke_interview_committee_access(p_application_id,p_member_id); $$;
create or replace function public.mark_staff_interview_committee_ready(p_application_id uuid)
returns jsonb language sql set search_path=''
as $$ select app_private.staff_mark_interview_committee_ready(p_application_id); $$;
create or replace function public.cancel_staff_interview_committee(p_application_id uuid,p_note text default null)
returns jsonb language sql set search_path=''
as $$ select app_private.staff_cancel_interview_committee(p_application_id,p_note); $$;

revoke all on function app_private.staff_can_manage_interview_committee(uuid) from public;
revoke all on function app_private.interview_committee_validation(uuid) from public;
revoke all on function app_private.interview_committee_members_json(uuid) from public;
revoke all on function app_private.current_interview_committee_for_application(uuid) from public;
revoke all on function app_private.issue_interview_committee_access(uuid,text,uuid,uuid) from public;
revoke all on function app_private.lookup_interview_committee_token(text) from public;
revoke all on function app_private.reopen_interview_committee_after_change(uuid,uuid,uuid,text) from public;
revoke all on function app_private.staff_interview_committee_context(uuid) from public;
revoke all on function app_private.staff_create_interview_committee(uuid,text,text,text,boolean,boolean,boolean,text) from public;
revoke all on function app_private.staff_refresh_interview_committee_packet(uuid) from public;
revoke all on function app_private.staff_issue_interview_committee_access(uuid,uuid) from public;
revoke all on function app_private.staff_revoke_interview_committee_access(uuid,uuid) from public;
revoke all on function app_private.staff_mark_interview_committee_ready(uuid) from public;
revoke all on function app_private.staff_cancel_interview_committee(uuid,text) from public;
revoke all on function app_private.server_interview_committee_context(text) from public;
revoke all on function app_private.server_leader_add_interview_committee_member(text,jsonb) from public;
revoke all on function app_private.server_leader_update_interview_committee_member(text,uuid,jsonb) from public;
revoke all on function app_private.server_leader_remove_interview_committee_member(text,uuid) from public;
revoke all on function app_private.server_leader_mark_interview_committee_ready(text) from public;
revoke all on function app_private.server_leader_issue_interview_committee_access(text,uuid) from public;
revoke all on function app_private.server_interview_committee_document_access(text,text) from public;

grant execute on function app_private.staff_interview_committee_context(uuid) to authenticated;
grant execute on function app_private.staff_create_interview_committee(uuid,text,text,text,boolean,boolean,boolean,text) to authenticated;
grant execute on function app_private.staff_refresh_interview_committee_packet(uuid) to authenticated;
grant execute on function app_private.staff_issue_interview_committee_access(uuid,uuid) to authenticated;
grant execute on function app_private.staff_revoke_interview_committee_access(uuid,uuid) to authenticated;
grant execute on function app_private.staff_mark_interview_committee_ready(uuid) to authenticated;
grant execute on function app_private.staff_cancel_interview_committee(uuid,text) to authenticated;
grant execute on function app_private.server_interview_committee_context(text) to service_role;
grant execute on function app_private.server_leader_add_interview_committee_member(text,jsonb) to service_role;
grant execute on function app_private.server_leader_update_interview_committee_member(text,uuid,jsonb) to service_role;
grant execute on function app_private.server_leader_remove_interview_committee_member(text,uuid) to service_role;
grant execute on function app_private.server_leader_mark_interview_committee_ready(text) to service_role;
grant execute on function app_private.server_leader_issue_interview_committee_access(text,uuid) to service_role;
grant execute on function app_private.server_interview_committee_document_access(text,text) to service_role;

revoke all on function public.current_staff_interview_committee(uuid) from public,anon;
revoke all on function public.create_staff_interview_committee(uuid,text,text,text,boolean,boolean,boolean,text) from public,anon;
revoke all on function public.refresh_staff_interview_committee_packet(uuid) from public,anon;
revoke all on function public.issue_staff_interview_committee_access(uuid,uuid) from public,anon;
revoke all on function public.revoke_staff_interview_committee_access(uuid,uuid) from public,anon;
revoke all on function public.mark_staff_interview_committee_ready(uuid) from public,anon;
revoke all on function public.cancel_staff_interview_committee(uuid,text) from public,anon;
grant execute on function public.current_staff_interview_committee(uuid) to authenticated;
grant execute on function public.create_staff_interview_committee(uuid,text,text,text,boolean,boolean,boolean,text) to authenticated;
grant execute on function public.refresh_staff_interview_committee_packet(uuid) to authenticated;
grant execute on function public.issue_staff_interview_committee_access(uuid,uuid) to authenticated;
grant execute on function public.revoke_staff_interview_committee_access(uuid,uuid) to authenticated;
grant execute on function public.mark_staff_interview_committee_ready(uuid) to authenticated;
grant execute on function public.cancel_staff_interview_committee(uuid,text) to authenticated;
