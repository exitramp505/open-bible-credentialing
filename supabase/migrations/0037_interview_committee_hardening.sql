-- Chunk 3 hardening: align staff role checks with the live role helper signature,
-- expose token-scoped server RPCs only to service_role, and avoid false reopen events.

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
      or exists(select 1 from target t where app_private.user_has_role('credentialing_manager',t.region_id,null))
      or exists(select 1 from target t where app_private.user_has_role('regional_administrator',t.region_id,null))
      or exists(select 1 from target t where app_private.user_has_role('red',t.region_id,null))
      or exists(select 1 from target t where app_private.user_has_role('interview_coordinator',t.region_id,null))
    );
$$;

create or replace function app_private.reopen_interview_committee_after_change(p_committee_id uuid,p_actor_member_id uuid default null,p_actor_user_id uuid default null,p_reason text default 'committee_changed')
returns void
language plpgsql security definer set search_path=''
as $$
declare v_was_ready boolean := false;
begin
  select status='ready' into v_was_ready from app_private.interview_committees where id=p_committee_id;
  if coalesce(v_was_ready,false) then
    update app_private.interview_committees set status='draft',ready_at=null,updated_by=p_actor_user_id,updated_at=now()
    where id=p_committee_id;
    update app_private.interview_committee_access_tokens t set revoked_at=now()
    where t.revoked_at is null and t.member_id in (
      select m.id from app_private.interview_committee_members m where m.committee_id=p_committee_id and not m.is_leader
    );
    insert into app_private.interview_committee_events(committee_id,actor_user_id,actor_member_id,action,details)
    values(p_committee_id,p_actor_user_id,p_actor_member_id,'committee_reopened',jsonb_build_object('reason',p_reason));
  end if;
end;
$$;

-- Public-schema service wrappers are required for PostgREST/Netlify access, but are not callable
-- by anon or authenticated browser roles. Token verification and scope enforcement stay private.
create or replace function public.server_interview_committee_context(p_token text)
returns jsonb language sql set search_path=''
as $$ select app_private.server_interview_committee_context(p_token); $$;
create or replace function public.server_leader_add_interview_committee_member(p_token text,p_payload jsonb)
returns jsonb language sql set search_path=''
as $$ select app_private.server_leader_add_interview_committee_member(p_token,p_payload); $$;
create or replace function public.server_leader_update_interview_committee_member(p_token text,p_member_id uuid,p_payload jsonb)
returns jsonb language sql set search_path=''
as $$ select app_private.server_leader_update_interview_committee_member(p_token,p_member_id,p_payload); $$;
create or replace function public.server_leader_remove_interview_committee_member(p_token text,p_member_id uuid)
returns jsonb language sql set search_path=''
as $$ select app_private.server_leader_remove_interview_committee_member(p_token,p_member_id); $$;
create or replace function public.server_leader_mark_interview_committee_ready(p_token text)
returns jsonb language sql set search_path=''
as $$ select app_private.server_leader_mark_interview_committee_ready(p_token); $$;
create or replace function public.server_leader_issue_interview_committee_access(p_token text,p_member_id uuid)
returns jsonb language sql set search_path=''
as $$ select app_private.server_leader_issue_interview_committee_access(p_token,p_member_id); $$;
create or replace function public.server_interview_committee_document_access(p_token text,p_storage_path text)
returns jsonb language sql set search_path=''
as $$ select app_private.server_interview_committee_document_access(p_token,p_storage_path); $$;

revoke all on function public.server_interview_committee_context(text) from public,anon,authenticated;
revoke all on function public.server_leader_add_interview_committee_member(text,jsonb) from public,anon,authenticated;
revoke all on function public.server_leader_update_interview_committee_member(text,uuid,jsonb) from public,anon,authenticated;
revoke all on function public.server_leader_remove_interview_committee_member(text,uuid) from public,anon,authenticated;
revoke all on function public.server_leader_mark_interview_committee_ready(text) from public,anon,authenticated;
revoke all on function public.server_leader_issue_interview_committee_access(text,uuid) from public,anon,authenticated;
revoke all on function public.server_interview_committee_document_access(text,text) from public,anon,authenticated;
grant execute on function public.server_interview_committee_context(text) to service_role;
grant execute on function public.server_leader_add_interview_committee_member(text,jsonb) to service_role;
grant execute on function public.server_leader_update_interview_committee_member(text,uuid,jsonb) to service_role;
grant execute on function public.server_leader_remove_interview_committee_member(text,uuid) to service_role;
grant execute on function public.server_leader_mark_interview_committee_ready(text) to service_role;
grant execute on function public.server_leader_issue_interview_committee_access(text,uuid) to service_role;
grant execute on function public.server_interview_committee_document_access(text,text) to service_role;
