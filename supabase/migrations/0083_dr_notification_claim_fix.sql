-- Data-modifying CTE must be top-level within PL/pgSQL (not nested inside
-- RETURN COALESCE). Keep atomic claims and per-notification idempotency.
create or replace function public.server_claim_dr_notifications(
 p_limit int default 10,p_notification_id uuid default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare v_now timestamptz:=now(); v_items jsonb;
begin
 with chosen as (
   select o.id from app_private.dr_notification_outbox o
   join public.divorce_remarriage_cases c on c.id=o.case_id
   join public.user_accounts ua on ua.id=o.recipient_user_id and ua.status='active'
   where (p_notification_id is null or o.id=p_notification_id)
     and ((o.status='queued' and o.available_after<=v_now)
          or (o.status='processing' and o.claimed_at<v_now-interval '20 minutes'))
     and (o.reason in ('reminder','red_review') or c.assigned_interviewer_user_id=o.recipient_user_id)
   order by o.created_at for update of o skip locked
   limit least(greatest(coalesce(p_limit,10),1),20)
 ), claimed as (
   update app_private.dr_notification_outbox o
   set status='processing',claimed_at=v_now,attempts=o.attempts+1
   where o.id in (select id from chosen)
   returning o.id,o.case_id,o.recipient_user_id,o.reason
 )
 select coalesce(jsonb_agg(jsonb_build_object(
   'id',cl.id,'caseId',cl.case_id,'reason',cl.reason,
   'recipientEmail',ua.email,
   'recipientName',coalesce(nullif(ua.display_name,''),ua.email)
 ) order by cl.id),'[]'::jsonb) into v_items
 from claimed cl join public.user_accounts ua on ua.id=cl.recipient_user_id;
 return v_items;
end;
$$;
revoke all on function public.server_claim_dr_notifications(int,uuid) from public,anon,authenticated;
grant execute on function public.server_claim_dr_notifications(int,uuid) to service_role;
