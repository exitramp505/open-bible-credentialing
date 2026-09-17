-- Committee participants need the roster and qualifications, not other members' contact details
-- or access-link state. The interview leader keeps the full setup view.

create or replace function app_private.server_interview_committee_context(p_token text)
returns jsonb
language plpgsql security definer set search_path=''
as $$
declare
  v_access jsonb;
  v_member app_private.interview_committee_members%rowtype;
  v_committee app_private.interview_committees%rowtype;
  v_packet app_private.credential_packets%rowtype;
  v_members jsonb;
begin
  v_access:=app_private.lookup_interview_committee_token(p_token);
  select * into v_member from app_private.interview_committee_members where id=(v_access->>'memberId')::uuid;
  select * into v_committee from app_private.interview_committees where id=v_member.committee_id;
  select * into v_packet from app_private.credential_packets where id=v_committee.packet_id;

  if v_member.is_leader then
    v_members:=app_private.interview_committee_members_json(v_committee.id);
  else
    select coalesce(jsonb_agg(jsonb_build_object(
      'memberId',m.id,'name',m.name,'email','', 'phone',null,
      'isLeader',m.is_leader,'isRegionalBoardMember',m.is_regional_board_member,
      'isOpenBibleCredentialedMinister',m.is_open_bible_credentialed_minister,
      'isLocalOrApplicantChurch',m.is_local_or_applicant_church,
      'additionalRoleLabel',m.additional_role_label,'qualificationNote',null,
      'linkedUserId',null,'status',m.status,'addedVia',m.added_via,'createdAt',m.created_at,
      'accessActive',false,'accessExpiresAt',null
    ) order by m.is_leader desc,m.created_at),'[]'::jsonb) into v_members
    from app_private.interview_committee_members m
    where m.committee_id=v_committee.id and m.status='active';
  end if;

  return jsonb_build_object(
    'member',jsonb_build_object('memberId',v_member.id,'name',v_member.name,'email',v_member.email,'isLeader',v_member.is_leader),
    'committee',jsonb_build_object('committeeId',v_committee.id,'status',v_committee.status,'packetVersion',v_packet.version,'packetStatus',v_packet.status,'readyAt',v_committee.ready_at),
    'validation',app_private.interview_committee_validation(v_committee.id),
    'members',v_members,
    'packet',case when v_member.is_leader or v_committee.status in ('ready','in_progress') then jsonb_build_object(
      'packetId',v_packet.id,'applicationId',v_packet.application_id,'packetType',v_packet.packet_type,
      'version',v_packet.version,'status',v_packet.status,'ready',v_packet.ready,'createdAt',v_packet.created_at,'snapshot',v_packet.snapshot
    ) else null end,
    'expiresAt',v_access->>'expiresAt'
  );
end;
$$;

revoke all on function app_private.server_interview_committee_context(text) from public,anon,authenticated;
grant execute on function app_private.server_interview_committee_context(text) to service_role;
