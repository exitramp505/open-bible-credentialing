-- Atomic two-day cooldown for applicant and optional automated reference reminders.
-- A reservation remains in effect for 48 hours even after an uncertain failure.
alter table public.reference_requests
  add column reminder_reserved_at timestamptz,
  add column reminder_claim_id uuid;

CREATE OR REPLACE FUNCTION public.current_applicant_reference_context()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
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
      'reminderCount',r.reminder_count,'lastReminderAt',r.last_reminder_at,'reminderReservedAt',r.reminder_reserved_at,'reminderSending',r.reminder_claim_id is not null
    ) order by r.is_supplemental,r.slot_number nulls last,r.created_at) from public.reference_requests r where r.reference_set_id=rs.id and r.status not in ('replaced','cancelled')),'[]'::jsonb)
  ) from owned o left join rs on true;
$function$;

CREATE OR REPLACE FUNCTION public.server_prepare_reference_reminder(p_request_id uuid, p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare v_r public.reference_requests%rowtype; v_p public.people%rowtype; v_token text; v_claim uuid; v_next_allowed timestamptz;
begin
  select r.* into v_r from public.reference_requests r join public.people p on p.id=r.person_id where r.id=p_request_id and p.user_id=p_user_id for update of r;
  if v_r.id is null then raise exception 'Reference request not found'; end if;
  if v_r.status not in ('sent','delivered','opened','delivery_failed') then raise exception 'This reference is not eligible for a reminder'; end if;
  if v_r.reminder_claim_id is not null then raise exception 'A reminder for this reference is already being processed'; end if;
  v_next_allowed := greatest(v_r.last_reminder_at,v_r.reminder_reserved_at)+interval '48 hours';
  if v_next_allowed is not null and v_next_allowed>clock_timestamp() then
    raise exception 'Another reminder can be sent after %',to_char(v_next_allowed at time zone 'UTC','YYYY-MM-DD HH24:MI "UTC"');
  end if;
  -- Claim atomically before generating the secure recipient link.
  v_claim:=gen_random_uuid();
  update public.reference_requests set reminder_claim_id=v_claim,reminder_reserved_at=clock_timestamp(),updated_at=now() where id=v_r.id;
  select * into v_p from public.people where id=v_r.person_id;
  v_token := encode(extensions.gen_random_bytes(32),'hex');
  insert into public.reference_request_tokens(reference_request_id,token_hash,expires_at) values(v_r.id,app_private.reference_token_hash(v_token),now()+interval '21 days') on conflict(reference_request_id) do update set token_hash=excluded.token_hash,created_at=now(),expires_at=excluded.expires_at,revoked_at=null;
  update public.reference_requests set expires_at=now()+interval '21 days',updated_at=now() where id=v_r.id;
  return jsonb_build_object('requestId',v_r.id,'recipientName',v_r.recipient_name,'recipientEmail',v_r.recipient_email,'referenceType',v_r.reference_type,'claimId',v_claim,'templateKey',app_private.reference_template_key(v_r.reference_type),'token',v_token,'applicantName',coalesce(nullif(v_p.preferred_name,''),nullif(v_p.legal_name,''),'Applicant'));
end;
$function$;

CREATE OR REPLACE FUNCTION public.server_due_reference_reminders(p_limit integer DEFAULT 50)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare v_row public.reference_requests%rowtype; v_p public.people%rowtype; v_token text; v_claim uuid; v_items jsonb:='[]'::jsonb;
begin
  for v_row in select * from public.reference_requests r where r.status in ('sent','delivered','opened','delivery_failed') and r.reminder_count<2 and ((r.reminder_count=0 and r.sent_at<=now()-interval '4 days') or (r.reminder_count=1 and r.sent_at<=now()-interval '8 days')) and (r.last_reminder_at is null or r.last_reminder_at<=now()-interval '48 hours')
    and (r.reminder_reserved_at is null or r.reminder_reserved_at<=now()-interval '48 hours')
    and r.reminder_claim_id is null
    order by r.sent_at limit greatest(1,least(coalesce(p_limit,50),100)) for update of r skip locked loop
    v_claim:=gen_random_uuid();
    update public.reference_requests set reminder_claim_id=v_claim,reminder_reserved_at=clock_timestamp(),updated_at=now() where id=v_row.id;
    select * into v_p from public.people where id=v_row.person_id; v_token:=encode(extensions.gen_random_bytes(32),'hex');
    insert into public.reference_request_tokens(reference_request_id,token_hash,expires_at) values(v_row.id,app_private.reference_token_hash(v_token),now()+interval '21 days') on conflict(reference_request_id) do update set token_hash=excluded.token_hash,created_at=now(),expires_at=excluded.expires_at,revoked_at=null;
    update public.reference_requests set expires_at=now()+interval '21 days',updated_at=now() where id=v_row.id;
    v_items:=v_items||jsonb_build_array(jsonb_build_object('requestId',v_row.id,'recipientName',v_row.recipient_name,'recipientEmail',v_row.recipient_email,'referenceType',v_row.reference_type,'claimId',v_claim,'templateKey',app_private.reference_template_key(v_row.reference_type),'token',v_token,'applicantName',coalesce(nullif(v_p.preferred_name,''),nullif(v_p.legal_name,''),'Applicant')));
  end loop;
  return v_items;
end;
$function$;

CREATE OR REPLACE FUNCTION public.server_mark_reference_email_result(p_request_id uuid, p_provider_message_id text, p_success boolean, p_error text DEFAULT NULL::text, p_is_reminder boolean DEFAULT false)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare v_r public.reference_requests%rowtype;
begin
  select * into v_r from public.reference_requests where id=p_request_id for update;
  if v_r.id is null then raise exception 'Reference request not found'; end if;
  if p_is_reminder then
    if v_r.reminder_claim_id is null then raise exception 'No pending reminder to finalize'; end if;
    if p_success then
      update public.reference_requests set
        status=case when status in ('submitted','delivered','opened') then status else 'sent' end,
        provider_message_id=p_provider_message_id,reminder_count=reminder_count+1,
        last_reminder_at=clock_timestamp(),reminder_claim_id=null,updated_at=now()
        where id=p_request_id;
    else
      -- Keep the 48-hour reservation even if delivery is uncertain; preserve
      -- the earlier invitation status rather than calling it a delivery failure.
      update public.reference_requests set reminder_claim_id=null,updated_at=now() where id=p_request_id;
    end if;
  else
    if p_success then
      update public.reference_requests set
        status=case when status='submitted' then status else 'sent' end,
        provider_message_id=p_provider_message_id,sent_at=coalesce(sent_at,now()),updated_at=now()
        where id=p_request_id;
    else
      update public.reference_requests set
        status=case when status='submitted' then status else 'delivery_failed' end,updated_at=now()
        where id=p_request_id;
    end if;
  end if;
  insert into public.email_delivery_log(application_id,reference_request_id,template_key,recipient_email,provider_message_id,status,error_summary,sent_at,last_event_at) values(v_r.application_id,v_r.id,case when p_is_reminder then 'reference_reminder' else 'reference_request' end,v_r.recipient_email,p_provider_message_id,case when p_success then 'sent' else 'failed' end,left(p_error,500),case when p_success then now() else null end,now());
end;
$function$;

create or replace function public.current_applicant_reference_reminder_history()
returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'requestId',events.reference_request_id,'sentAt',events.sent_at
  ) order by events.sent_at desc),'[]'::jsonb)
  from (
    select e.reference_request_id,e.sent_at
    from public.email_delivery_log e
    join public.reference_requests r on r.id=e.reference_request_id
    join public.people p on p.id=r.person_id
    join public.credential_applications a on a.id=r.application_id
    where (select auth.uid()) is not null
      and p.user_id=(select auth.uid())
      and a.workflow_state not in ('withdrawn','declined','archived')
      and e.template_key='reference_reminder'
      and e.sent_at is not null
    order by e.sent_at desc limit 100
  ) events;
$$;
revoke all on function public.current_applicant_reference_reminder_history() from public,anon,authenticated;
grant execute on function public.current_applicant_reference_reminder_history() to authenticated,service_role;
