
-- Shared administrative operations for the dashboard, MCP and scheduled worker.
create table public.cc_integration_state (
 source text primary key check(source in ('jotform','gmail','pathwright','background_check','payment','documents','worker')),
 status text not null check(status in ('healthy','partial','blocked','not_checked')),
 detail text not null default '' check(length(detail)<=1200),
 checked_at timestamptz,
 last_success_at timestamptz,
 updated_at timestamptz not null default now()
);
alter table public.cc_integration_state enable row level security;
revoke all on public.cc_integration_state from public,anon,authenticated,cc_mcp_client;
grant select on public.cc_integration_state to authenticated;
grant select,insert,update on public.cc_integration_state to service_role;
create policy cc_integration_staff_read on public.cc_integration_state for select to authenticated
 using (exists(select 1 from public.cc_staff s where s.user_id=(select auth.uid())));
insert into public.cc_integration_state(source,status,detail) values
 ('jotform','partial','Numbered form imports and receipt history available; current source coverage still being reconciled.'),
 ('gmail','not_checked','Credentialing mailbox and staff correspondence are available to the worker.'),
 ('pathwright','not_checked','Completion records and notification evidence need reconciliation.'),
 ('background_check','not_checked','PeopleFacts invitation and report notifications need reconciliation.'),
 ('payment','not_checked','Open Bible payment receipts need reconciliation.'),
 ('documents','blocked','No original files indexed in private storage at the time of the audit. Attachment transfer is not yet validated.'),
 ('worker','not_checked','Expanded recurring administration has not yet completed a run.');
create unique index cc_management_operation_once on public.cc_activity((details->>'operation_id'))
 where event_type='management.action' and details ? 'operation_id';

create function public.cc_management_action(p_actor_id uuid,p_operation_id text,p_action text,p_args jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 a public.cc_applicants%rowtype; r public.cc_requirements%rowtype; s public.cc_source_records%rowtype;
 applicant uuid; result jsonb; old_event public.cc_activity%rowtype; message text;
 mode text; req text; st text; prov text; source_key text; evidence text; patch jsonb; event_id uuid; linked_id uuid;
 source_name text; state text; checked timestamptz;
begin
 if p_actor_id is not null and not exists(select 1 from public.cc_staff where user_id=p_actor_id) then raise exception 'Staff access required'; end if;
 if p_operation_id is null or length(p_operation_id) not between 8 and 200 or p_args is null or jsonb_typeof(p_args)<>'object' then raise exception 'Invalid operation'; end if;
 if p_action='integration_check' then
   source_name:=p_args->>'source';state:=p_args->>'status';message:=trim(coalesce(p_args->>'detail',''));
   if source_name not in ('jotform','gmail','pathwright','background_check','payment','documents','worker') or state not in ('healthy','partial','blocked','not_checked') or length(message)>1200 then raise exception 'Invalid integration check'; end if;
   checked:=now();
   insert into public.cc_integration_state(source,status,detail,checked_at,last_success_at,updated_at)
   values(source_name,state,message,checked,case when state='healthy' then checked end,checked)
   on conflict(source) do update set status=excluded.status,detail=excluded.detail,checked_at=excluded.checked_at,
   last_success_at=coalesce(excluded.last_success_at,cc_integration_state.last_success_at),updated_at=excluded.updated_at;
   return jsonb_build_object('source',source_name,'status',state,'checked_at',checked);
 end if;
 perform pg_advisory_xact_lock(hashtextextended('cc-management:'||p_operation_id,0));
 select * into old_event from public.cc_activity where event_type='management.action' and details->>'operation_id'=p_operation_id;
 if found then
  if old_event.details->>'action' is distinct from p_action or (p_args ? 'applicant_id' and old_event.applicant_id::text is distinct from p_args->>'applicant_id') then raise exception 'Operation ID already used'; end if;
  return coalesce(old_event.details->'result','{}'::jsonb)||jsonb_build_object('already_applied',true);
 end if;
 if p_action='enroll_intake' then
  if p_actor_id is null then raise exception 'Enrollment must be attributed to an authorized staff account'; end if;
  applicant:=public.cc_enroll_intake((p_args->>'source_id')::uuid,p_actor_id);
  select * into a from public.cc_applicants where id=applicant;
  message:='Enrolled new inquiry';
  result:=jsonb_build_object('applicant_id',applicant,'full_name',a.full_name);
 else
  applicant:=(p_args->>'applicant_id')::uuid;
  select * into a from public.cc_applicants where id=applicant for update;
  if not found then raise exception 'Applicant not found'; end if;
  if p_action='update_applicant' then
   patch:=p_args->'patch';
   if jsonb_typeof(patch) is distinct from 'object' or patch='{}'::jsonb or exists(select 1 from jsonb_object_keys(patch) k where k not in ('full_name','email','phone','district','credential_type','status','stage','waiting_on','next_action','follow_up_on','assigned_to')) then raise exception 'Invalid applicant fields'; end if;
   if p_actor_id is null and patch ? 'status' then raise exception 'Lifecycle decisions require staff attribution'; end if;
   update public.cc_applicants set
    full_name=case when patch ? 'full_name' then trim(patch->>'full_name') else full_name end,
    email=case when patch ? 'email' then nullif(lower(trim(patch->>'email')),'') else email end,
    phone=case when patch ? 'phone' then nullif(patch->>'phone','') else phone end,
    district=case when patch ? 'district' then nullif(patch->>'district','') else district end,
    credential_type=case when patch ? 'credential_type' then nullif(patch->>'credential_type','') else credential_type end,
    status=case when patch ? 'status' then patch->>'status' else status end,
    stage=case when patch ? 'stage' then patch->>'stage' else stage end,
    waiting_on=case when patch ? 'waiting_on' then patch->>'waiting_on' else waiting_on end,
    next_action=case when patch ? 'next_action' then coalesce(patch->>'next_action','') else next_action end,
    follow_up_on=case when patch ? 'follow_up_on' then nullif(patch->>'follow_up_on','')::date else follow_up_on end,
    assigned_to=case when patch ? 'assigned_to' then nullif(patch->>'assigned_to','') else assigned_to end
    where id=applicant returning * into a;
   message:=coalesce(nullif(trim(p_args->>'summary'),''),'Updated applicant workflow');
   result:=jsonb_build_object('applicant_id',applicant,'stage',a.stage,'status',a.status,'waiting_on',a.waiting_on,'next_action',a.next_action,'follow_up_on',a.follow_up_on);
  elsif p_action='add_note' then
   evidence:=trim(coalesce(p_args->>'note',''));
   if length(evidence) not between 1 and 8000 then raise exception 'Invalid note'; end if;
   update public.cc_applicants set notes=concat_ws(E'\n\n',nullif(notes,''),to_char(now() at time zone 'America/New_York','YYYY-MM-DD')||' — '||evidence) where id=applicant;
   message:=coalesce(nullif(trim(p_args->>'summary'),''),'Added applicant note');
   result:=jsonb_build_object('applicant_id',applicant,'note_added',true);
  elsif p_action='set_requirement' then
   req:=p_args->>'requirement_key';st:=p_args->>'status';mode:=coalesce(p_args->>'mode','staff');evidence:=trim(coalesce(p_args->>'evidence',''));
   if st not in ('missing','received','verified','waived','not_applicable') or mode not in ('staff','source') or length(evidence)>8000 then raise exception 'Invalid requirement update'; end if;
   if mode='staff' and p_actor_id is null then raise exception 'Staff decision must be attributed to an authorized staff account'; end if;
   if mode='source' and (st<>'received' or evidence='') then raise exception 'Source receipts use record_evidence for confirmed completion'; end if;
   select * into r from public.cc_requirements where applicant_id=applicant and requirement_key=req for update;
   if not found then raise exception 'Requirement not found'; end if;
   if mode='staff' or (r.status in ('missing','received') and (r.status='missing' or st='received')) then
    update public.cc_requirements set status=st,source=case when mode='staff' then 'Staff' else 'Automation' end,
      evidence_note=case when evidence='' then evidence_note else evidence end
    where id=r.id returning * into r;
   end if;
   message:=r.label||' — '||r.status;
   result:=jsonb_build_object('applicant_id',applicant,'requirement_key',req,'status',r.status);
  elsif p_action='add_requirement' then
   message:=trim(coalesce(p_args->>'label',''));
   if length(message) not between 1 and 200 then raise exception 'Invalid requirement label'; end if;
   insert into public.cc_requirements(applicant_id,requirement_key,label,status,source)
   values(applicant,'manual:'||gen_random_uuid()::text,message,'missing',case when p_actor_id is null then 'Automation' else 'Staff' end) returning * into r;
   message:='Added requirement: '||r.label;
   result:=jsonb_build_object('applicant_id',applicant,'requirement_key',r.requirement_key,'status',r.status);
  elsif p_action='record_evidence' then
   prov:=p_args->>'provider';source_key:=p_args->>'external_id';req:=nullif(p_args->>'requirement_key','');st:=coalesce(p_args->>'status','received');evidence:=trim(coalesce(p_args->>'summary',''));
   if a.status<>'active' or prov not in ('gmail','pathwright','background_check','payment','staff','google_drive') or source_key is null or length(source_key) not between 1 and 300 or length(evidence) not between 1 and 1200 or st not in ('received','verified') then raise exception 'Invalid source evidence'; end if;
   if st='verified' and not ((prov='payment' and req='application_fee') or (prov='pathwright' and req='pathwright') or (prov='staff' and p_actor_id is not null)) then raise exception 'Only objective payment/course completion or attributed staff decisions can verify requirements'; end if;
   if req is not null then
    select * into r from public.cc_requirements where applicant_id=applicant and requirement_key=req for update;
    if not found then raise exception 'Requirement not found'; end if;
   end if;
   insert into public.cc_source_records(source_system,external_form_id,external_record_id,applicant_id,match_status,source_created_at,metadata)
   values(prov,coalesce(req,'communication'),source_key,applicant,'matched',coalesce(nullif(p_args->>'occurred_at','')::timestamptz,now()),
     jsonb_build_object('region','East','kind',coalesce(req,'communication'),'applicant_name',a.full_name,'form_title',prov||' evidence','summary',evidence))
   on conflict(source_system,external_form_id,external_record_id) do nothing;
   select * into s from public.cc_source_records where source_system=prov and external_form_id=coalesce(req,'communication') and external_record_id=source_key;
   if not found or s.applicant_id is distinct from applicant or s.match_status<>'matched' then raise exception 'Evidence already belongs to another record or was rejected'; end if;
   if req is not null and r.status in ('missing','received') then
    update public.cc_requirements set status=st,source=prov,evidence_note=evidence where id=r.id returning * into r;
   end if;
   message:=evidence;result:=jsonb_build_object('applicant_id',applicant,'source_record_id',s.id,'requirement_key',req,'status',case when req is not null then r.status end);
  elsif p_action='resolve_submission' then
   linked_id:=(p_args->>'source_id')::uuid;st:=p_args->>'decision';
   if st not in ('matched','ignored') then raise exception 'Invalid submission decision'; end if;
   update public.cc_source_records set match_status=st where id=linked_id and applicant_id=applicant and match_status='needs_review' returning * into s;
   if not found then raise exception 'Submission unavailable or already resolved'; end if;
   message:='Submission '||st;result:=jsonb_build_object('applicant_id',applicant,'source_record_id',s.id,'match_status',s.match_status);
  else raise exception 'Unknown management action';
  end if;
 end if;
 insert into public.cc_activity(applicant_id,actor_id,event_type,details)
 values(applicant,p_actor_id,'management.action',jsonb_build_object('operation_id',p_operation_id,'action',p_action,'summary',left(message,1200),'origin',case when p_actor_id is null then 'automation' else 'staff assistant' end,'result',result))
 returning id into event_id;
 return result||jsonb_build_object('activity_id',event_id);
end;
$$;
revoke all on function public.cc_management_action(uuid,text,text,jsonb) from public,anon,authenticated,cc_mcp_client;
grant execute on function public.cc_management_action(uuid,text,text,jsonb) to service_role;

