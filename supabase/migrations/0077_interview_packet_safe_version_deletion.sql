-- Remove disposable interview packet versions without ever deleting applicant
-- source records. A packet assigned to an interview committee is immutable.
-- Only staff who can BUILD packets for this applicant may delete versions.
create or replace function app_private.delete_staff_interview_packet(p_packet_id uuid)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_application_id uuid;
  v_packet app_private.credential_packets%rowtype;
  v_next_id uuid;
begin
  if v_actor is null then raise exception 'Authentication required'; end if;
  select cp.application_id into v_application_id
  from app_private.credential_packets cp
  where cp.id=p_packet_id and cp.packet_type='pre_interview';
  if v_application_id is null then raise exception 'Interview packet not found'; end if;

  if not app_private.staff_can_build_interview_packet(v_application_id) then
    raise exception 'Your role cannot delete this interview packet';
  end if;

  -- The builder also locks the application row, serializing build/delete and
  -- preserving a single current packet even when staff work concurrently.
  perform 1 from public.credential_applications
  where id=v_application_id for update;

  select * into v_packet from app_private.credential_packets cp
  where cp.id=p_packet_id and cp.packet_type='pre_interview' for update;
  if v_packet.id is null then raise exception 'Interview packet not found'; end if;

  if exists(
    select 1 from app_private.interview_committees ic where ic.packet_id=p_packet_id
  ) then
    raise exception 'This packet is assigned to an interview committee and cannot be deleted';
  end if;

  delete from app_private.credential_packets where id=p_packet_id;

  if v_packet.status='frozen' then
    select cp.id into v_next_id from app_private.credential_packets cp
    where cp.application_id=v_packet.application_id and cp.packet_type=v_packet.packet_type
    order by cp.version desc limit 1;
    if v_next_id is not null then
      update app_private.credential_packets set status='frozen' where id=v_next_id;
    end if;
  end if;

  insert into public.audit_events(person_id,application_id,actor_user_id,action,details)
  values(v_packet.person_id,v_packet.application_id,v_actor,
    'pre_interview_packet_deleted',
    jsonb_build_object('packetId',v_packet.id,'version',v_packet.version,
      'wasCurrent',v_packet.status='frozen','promotedPacketId',v_next_id));

  return jsonb_build_object('deleted',true,'version',v_packet.version);
end;
$$;

revoke all on function app_private.delete_staff_interview_packet(uuid) from public,anon,authenticated;
grant execute on function app_private.delete_staff_interview_packet(uuid) to authenticated,service_role;

create or replace function public.delete_staff_interview_packet(p_packet_id uuid)
returns jsonb
language sql
set search_path=''
as $$ select app_private.delete_staff_interview_packet(p_packet_id); $$;

revoke all on function public.delete_staff_interview_packet(uuid) from public,anon;
grant execute on function public.delete_staff_interview_packet(uuid) to authenticated,service_role;
