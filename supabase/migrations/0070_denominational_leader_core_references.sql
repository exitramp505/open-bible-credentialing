-- Denominational leaders may provide an ordinary core ministry reference.
-- This type is DIFFERENT from the supplemental 'denomination' reference,
-- which only verifies previous/current credentials with another body.
-- Preserve all existing rows, templates, privileges, and invoker permissions.

alter table public.reference_requests drop constraint reference_requests_reference_type_check;
alter table public.reference_requests add constraint reference_requests_reference_type_check
  check (reference_type in ('pastor','pastor_substitute','employer','individual','denominational_leader','denomination'));

CREATE OR REPLACE FUNCTION app_private.reference_template_key(p_type text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select case p_type when 'pastor' then 'reference_pastor' when 'employer' then 'reference_employer' when 'denomination' then 'reference_denomination' when 'denominational_leader' then 'reference_individual' else 'reference_individual' end;
$function$;


CREATE OR REPLACE FUNCTION public.save_applicant_reference_contacts(p_application_id uuid, p_pastor_available boolean, p_pastor_unavailable_explanation text, p_contacts jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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
      elsif v_type not in ('employer','individual','denominational_leader') then raise exception 'References 2 and 3 must be individual, employer, or denominational leader references'; end if;
      v_core_count := v_core_count+1;
      insert into public.reference_requests(reference_set_id,application_id,person_id,region_id,district_id,slot_number,is_supplemental,reference_type,recipient_name,recipient_email,recipient_phone,relationship_capacity,organization_name) values(v_set,p_application_id,v_person,v_region,v_district,v_slot,false,v_type,v_name,v_email,v_phone,v_relationship,v_org);
    end if;
  end loop;
  if v_core_count<>3 or (select count(distinct slot_number) from public.reference_requests where reference_set_id=v_set and status='draft' and not is_supplemental)<>3 then raise exception 'Exactly three core references are required'; end if;
  if v_denomination_required and v_denom_count<>1 then raise exception 'A denomination reference is required because prior or current credentials were reported'; end if;
  if not v_denomination_required and v_denom_count<>0 then raise exception 'Unexpected denomination reference'; end if;
  return public.current_applicant_reference_context();
end;
$function$;


CREATE OR REPLACE FUNCTION public.server_replace_reference(p_request_id uuid, p_user_id uuid, p_reference_type text, p_recipient_name text, p_recipient_email text, p_recipient_phone text DEFAULT NULL::text, p_relationship_capacity text DEFAULT NULL::text, p_organization_name text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare v_old public.reference_requests%rowtype; v_new uuid; v_type text; v_email text; v_token text; v_p public.people%rowtype;
begin
  select r.* into v_old from public.reference_requests r join public.people p on p.id=r.person_id where r.id=p_request_id and p.user_id=p_user_id;
  if v_old.id is null then raise exception 'Reference request not found'; end if;
  if v_old.status in ('submitted','replaced','cancelled') then raise exception 'A completed or inactive reference cannot be replaced'; end if;
  v_type := lower(trim(coalesce(p_reference_type,''))); v_email := lower(trim(coalesce(p_recipient_email,'')));
  if trim(coalesce(p_recipient_name,''))='' or v_email='' or position('@' in v_email)=0 then raise exception 'Replacement reference needs a valid name and email'; end if;
  if v_old.is_supplemental then v_type:='denomination'; elsif v_old.slot_number=1 then v_type:=v_old.reference_type; elsif v_type not in ('individual','employer','denominational_leader') then raise exception 'Replacement must be an individual, employer, or denominational leader'; end if;
  if exists(select 1 from public.reference_requests r where r.reference_set_id=v_old.reference_set_id and r.id<>v_old.id and r.status not in ('replaced','cancelled') and lower(r.recipient_email)=v_email) then raise exception 'That email is already used by another active reference'; end if;
  update public.reference_requests set status='replaced',updated_at=now() where id=v_old.id; update public.reference_request_tokens set revoked_at=now() where reference_request_id=v_old.id;
  insert into public.reference_requests(reference_set_id,application_id,person_id,region_id,district_id,slot_number,is_supplemental,reference_type,recipient_name,recipient_email,recipient_phone,relationship_capacity,organization_name,status,expires_at) values(v_old.reference_set_id,v_old.application_id,v_old.person_id,v_old.region_id,v_old.district_id,v_old.slot_number,v_old.is_supplemental,v_type,trim(p_recipient_name),v_email,nullif(trim(coalesce(p_recipient_phone,'')),''),nullif(trim(coalesce(p_relationship_capacity,'')),''),nullif(trim(coalesce(p_organization_name,'')),''),'queued',now()+interval '21 days') returning id into v_new;
  update public.reference_requests set replaced_by_request_id=v_new where id=v_old.id;
  v_token := encode(extensions.gen_random_bytes(32),'hex'); insert into public.reference_request_tokens(reference_request_id,token_hash,expires_at) values(v_new,app_private.reference_token_hash(v_token),now()+interval '21 days');
  select * into v_p from public.people where id=v_old.person_id;
  insert into public.audit_events(person_id,application_id,actor_user_id,action,details) values(v_old.person_id,v_old.application_id,p_user_id,'reference_replaced',jsonb_build_object('old_request_id',v_old.id,'new_request_id',v_new));
  return jsonb_build_object('requestId',v_new,'recipientName',trim(p_recipient_name),'recipientEmail',v_email,'referenceType',v_type,'templateKey',app_private.reference_template_key(v_type),'token',v_token,'applicantName',coalesce(nullif(v_p.preferred_name,''),nullif(v_p.legal_name,''),'Applicant'));
end;
$function$;
