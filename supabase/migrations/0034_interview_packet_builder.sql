-- Versioned credential packet framework. Chunk 2 builds pre-interview packets only,
-- while reserving post_interview and national_final packet types for later workflows.

create table if not exists app_private.credential_packets (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.credential_applications(id) on delete cascade,
  person_id uuid not null references public.people(id) on delete cascade,
  region_id uuid references public.regions(id),
  packet_type text not null check (packet_type in ('pre_interview','post_interview','national_final')),
  version integer not null check (version > 0),
  status text not null default 'frozen' check (status in ('frozen','superseded')),
  ready boolean not null default false,
  snapshot jsonb not null,
  created_by uuid not null references public.user_accounts(id),
  created_at timestamptz not null default now(),
  unique(application_id, packet_type, version)
);

create index if not exists credential_packets_person_idx on app_private.credential_packets(person_id);
create index if not exists credential_packets_region_idx on app_private.credential_packets(region_id);
create index if not exists credential_packets_created_by_idx on app_private.credential_packets(created_by);
create index if not exists credential_packets_application_type_created_idx on app_private.credential_packets(application_id,packet_type,created_at desc);

revoke all on app_private.credential_packets from public, anon, authenticated;
grant select, insert, update, delete on app_private.credential_packets to service_role;

-- Interview packets retain interview-relevant disclosures, but must not spread identity/tax
-- identifiers into a committee packet if future forms add them.
create or replace function app_private.packet_scrub_identifiers(p_value jsonb)
returns jsonb
language plpgsql
immutable
set search_path=''
as $$
declare
  v_type text := jsonb_typeof(p_value);
  v_result jsonb;
begin
  if p_value is null then return null; end if;
  if v_type='object' then
    select coalesce(jsonb_object_agg(e.key, app_private.packet_scrub_identifiers(e.value)),'{}'::jsonb)
      into v_result
    from jsonb_each(p_value) e
    where lower(e.key) not like '%ssn%'
      and lower(e.key) not like '%socialsecurity%'
      and lower(e.key) not like '%social_security%'
      and lower(e.key) not like '%taxpayeridentification%'
      and lower(e.key) not like '%taxpayer_identification%'
      and lower(e.key) not like '%taxid%'
      and lower(e.key) not like '%tax_id%'
      and lower(e.key) not like '%tin%'
      and lower(e.key) not like '%passportnumber%'
      and lower(e.key) not like '%passport_number%'
      and lower(e.key) not like '%driverslicense%'
      and lower(e.key) not like '%driver_license%';
    return v_result;
  elsif v_type='array' then
    select coalesce(jsonb_agg(app_private.packet_scrub_identifiers(a.value)),'[]'::jsonb)
      into v_result from jsonb_array_elements(p_value) a;
    return v_result;
  end if;
  return p_value;
end;
$$;

create or replace function app_private.staff_can_build_interview_packet(p_application_id uuid)
returns boolean
language sql
stable
security definer
set search_path=''
as $$
  with target as (
    select coalesce(a.region_id,a.suggested_region_id) as region_id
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

create or replace function app_private.assemble_pre_interview_packet(p_application_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path=''
as $$
declare
  v_app public.credential_applications%rowtype;
  v_person public.people%rowtype;
  v_ga jsonb := '{}'::jsonb;
  v_application jsonb := '{}'::jsonb;
  v_ga_submitted boolean := false;
  v_application_submitted boolean := false;
  v_photo boolean := false;
  v_resume boolean := false;
  v_transcripts boolean := false;
  v_references_complete boolean := false;
  v_doctrine_complete boolean := false;
  v_background_complete boolean := false;
  v_dr_complete boolean := false;
  v_readiness jsonb;
  v_ready boolean;
  v_region_name text;
  v_district_name text;
  v_credential_name text;
  v_result jsonb;
begin
  if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
  if not app_private.current_staff_can_view_application(p_application_id) then raise exception 'Not authorized for this applicant'; end if;

  select * into v_app from public.credential_applications where id=p_application_id;
  if v_app.id is null then raise exception 'Applicant not found'; end if;
  select * into v_person from public.people where id=v_app.person_id;
  select r.name into v_region_name from public.regions r where r.id=coalesce(v_app.region_id,v_app.suggested_region_id);
  select d.name into v_district_name from public.districts d where d.id=coalesce(v_app.district_id,v_app.suggested_district_id);
  select ct.name into v_credential_name from public.credential_types ct where ct.id=v_app.credential_type_id;

  select app_private.packet_scrub_identifiers(fs.answers), fs.status='submitted'
    into v_ga, v_ga_submitted
  from public.form_submissions fs
  join public.form_templates ft on ft.id=fs.form_template_id
  where fs.application_id=v_app.id and ft.form_key='getting_acquainted'
  order by ft.version desc, fs.updated_at desc limit 1;
  v_ga:=coalesce(v_ga,'{}'::jsonb); v_ga_submitted:=coalesce(v_ga_submitted,false);

  select app_private.packet_scrub_identifiers(fs.answers), fs.status='submitted'
    into v_application, v_application_submitted
  from public.form_submissions fs
  join public.form_templates ft on ft.id=fs.form_template_id
  where fs.application_id=v_app.id and ft.form_key='ministerial_credentials_application'
  order by ft.version desc, fs.updated_at desc limit 1;
  v_application:=coalesce(v_application,'{}'::jsonb); v_application_submitted:=coalesce(v_application_submitted,false);

  select
    coalesce(bool_or(split_part(split_part(o.name,'/',4),'__',1)='photo'),false),
    coalesce(bool_or(split_part(split_part(o.name,'/',4),'__',1)='resume'),false),
    coalesce(bool_or(split_part(split_part(o.name,'/',4),'__',1)='transcripts'),false)
    into v_photo,v_resume,v_transcripts
  from storage.objects o
  where o.bucket_id='credentialing-uploads' and split_part(o.name,'/',3)=v_app.id::text;

  select coalesce(rs.status='completed',false) into v_references_complete
  from public.reference_sets rs where rs.application_id=v_app.id order by rs.created_at desc limit 1;
  v_references_complete:=coalesce(v_references_complete,false);

  select coalesce(da.status='completed',false) into v_doctrine_complete
  from public.doctrine_attempts da where da.application_id=v_app.id order by da.attempt_number desc limit 1;
  v_doctrine_complete:=coalesce(v_doctrine_complete,false);

  select coalesce(bc.status='complete',false) into v_background_complete
  from app_private.background_check_cases bc where bc.application_id=v_app.id and bc.is_current order by bc.case_number desc limit 1;
  v_background_complete:=coalesce(v_background_complete,false);

  select not exists(
    select 1 from public.divorce_remarriage_cases dr
    where dr.application_id=v_app.id
      and dr.status not in ('regional_action_complete','resolved_approved','resolved_not_approved','cancelled')
  ) into v_dr_complete;

  v_readiness:=jsonb_build_array(
    jsonb_build_object('key','getting_acquainted','label','Getting Acquainted','complete',v_ga_submitted,'blocking',true),
    jsonb_build_object('key','credential_application','label','Application for Ministerial Credentials','complete',v_application_submitted,'blocking',true),
    jsonb_build_object('key','photo','label','Personal photo','complete',v_photo,'blocking',true),
    jsonb_build_object('key','resume','label','Ministerial résumé','complete',v_resume,'blocking',true),
    jsonb_build_object('key','transcripts','label','Educational transcripts / certificates','complete',v_transcripts,'blocking',true),
    jsonb_build_object('key','references','label','References','complete',v_references_complete,'blocking',true),
    jsonb_build_object('key','doctrine','label','Doctrinal assessment and review','complete',v_doctrine_complete,'blocking',true),
    jsonb_build_object('key','background','label','Background check review','complete',v_background_complete,'blocking',true),
    jsonb_build_object('key','divorce_remarriage','label','Divorce & Remarriage review, if applicable','complete',v_dr_complete,'blocking',true),
    jsonb_build_object('key','orientation_external','label','Orientation / Pathwright completion','complete',false,'blocking',false,'tracked',false,'note','Not yet tracked natively; verify in the current training system before interview.')
  );

  v_ready:=v_ga_submitted and v_application_submitted and v_photo and v_resume and v_transcripts
    and v_references_complete and v_doctrine_complete and v_background_complete and v_dr_complete;

  v_result:=jsonb_build_object(
    'packetType','pre_interview',
    'confidentiality','CONFIDENTIAL · READ ONLY · PRE-INTERVIEW CREDENTIAL PACKET',
    'generatedAt',now(),
    'readyForInterview',v_ready,
    'readiness',v_readiness,
    'applicant',jsonb_build_object(
      'applicationId',v_app.id,'displayId',v_app.display_id,'personId',v_person.id,
      'name',coalesce(nullif(v_person.preferred_name,''),nullif(v_person.legal_name,''),'Applicant'),
      'legalName',v_person.legal_name,'email',v_person.email,'phone',v_person.phone,
      'mailingAddress',coalesce(v_person.mailing_address,'{}'::jsonb),
      'homeChurchName',v_person.home_church_name,'pastorName',v_person.pastor_name,'pastorEmail',v_person.pastor_email,
      'ministryAffiliation',v_person.ministry_affiliation,'credentialType',v_credential_name,
      'region',v_region_name,'district',v_district_name,'workflowState',v_app.workflow_state
    ),
    'gettingAcquainted',v_ga,
    'credentialApplication',v_application,
    'documents',coalesce((
      select jsonb_agg(jsonb_build_object(
        'kind',split_part(split_part(o.name,'/',4),'__',1),
        'filename',regexp_replace(split_part(o.name,'/',4),'^[^_]+__',''),
        'storagePath',o.name,'createdAt',o.created_at,'updatedAt',o.updated_at
      ) order by o.created_at)
      from storage.objects o
      where o.bucket_id='credentialing-uploads'
        and split_part(o.name,'/',3)=v_app.id::text
        and split_part(split_part(o.name,'/',4),'__',1) in ('photo','resume','transcripts')
    ),'[]'::jsonb),
    'references',coalesce((
      select jsonb_agg(jsonb_build_object(
        'referenceType',rr.reference_type,'recipientName',rr.recipient_name,
        'relationshipCapacity',rr.relationship_capacity,'organizationName',rr.organization_name,
        'submittedAt',rs.submitted_at,'answers',app_private.packet_scrub_identifiers(rs.answers),'flags',rs.flags
      ) order by coalesce(rr.slot_number,999),rs.submitted_at)
      from public.reference_submissions rs
      join public.reference_requests rr on rr.id=rs.reference_request_id
      where rs.application_id=v_app.id
    ),'[]'::jsonb),
    'doctrine',coalesce((
      select jsonb_build_object(
        'attemptNumber',da.attempt_number,'mode',da.mode,'status',da.status,'submittedAt',da.submitted_at,
        'objectiveScore',da.objective_score,'essayScore',da.essay_score,'finalScore',da.final_score,
        'finalPercentage',da.final_percentage,'resultCode',da.result_code,'thresholdLabel',da.threshold_policy_label_snapshot,
        'concerns',coalesce((select jsonb_agg(jsonb_build_object('doctrinalConcern',er.doctrinal_concern,'concernNote',er.concern_note,'graderNote',er.grader_note,'score',er.score) order by er.question_id) from public.doctrine_essay_reviews er where er.attempt_id=da.id),'[]'::jsonb)
      ) from public.doctrine_attempts da where da.application_id=v_app.id order by da.attempt_number desc limit 1
    ),jsonb_build_object('status','not_started')),
    'backgroundCheck',coalesce((
      select jsonb_build_object(
        'status',bc.status,'requestedAt',bc.requested_at,'reportReceivedAt',bc.report_received_at,
        'completedAt',bc.completed_at,'followUpNote',bc.follow_up_note,
        'reportAccess','Restricted report remains in the protected background-check workflow; it is not copied into the interview packet snapshot.'
      ) from app_private.background_check_cases bc where bc.application_id=v_app.id and bc.is_current order by bc.case_number desc limit 1
    ),jsonb_build_object('status','not_requested')),
    'divorceRemarriage',coalesce((
      select jsonb_agg(jsonb_build_object(
        'subjectType',dr.subject_type,'subjectName',dr.subject_name,'status',dr.status,
        'redReviewedAt',dr.red_reviewed_at,'boardReadyAt',dr.board_ready_at,'resolvedAt',dr.resolved_at,
        'protectedDetail','Detailed D&R interview material stays in the protected D&R workflow.'
      ) order by dr.created_at)
      from public.divorce_remarriage_cases dr where dr.application_id=v_app.id
    ),'[]'::jsonb),
    'sitWaiver',coalesce((
      select jsonb_build_object(
        'status',sw.status,'screening',sw.screening,'answers',app_private.packet_scrub_identifiers(sw.answers),
        'submittedAt',sw.submitted_at,'redDecision',sw.red_decision,'redDecidedAt',sw.red_decided_at,
        'nationalDecision',sw.national_decision,'nationalDecidedAt',sw.national_decided_at
      ) from app_private.sit_waiver_cases sw where sw.application_id=v_app.id
    ),jsonb_build_object('status','not_started')),
    'interviewPreparation',jsonb_build_object(
      'instructions','Review the complete packet before the interview. Select questions based on areas requiring clarification and document committee notes separately.',
      'focusAreas',jsonb_build_array('Call and spiritual formation','Open Bible alignment','Doctrine and theological differences','Marriage and family','Integrity and financial stewardship','Ministry practice and leadership','Prior affiliations and references','Background or exception items requiring clarification'),
      'committeeNotes',''
    ),
    'privacy',jsonb_build_object(
      'excluded',jsonb_build_array('immigration/legal-status uploads','raw background-check report files','raw protected D&R interview payloads','SSN/TIN/tax and identity-document numbers'),
      'reason','These records remain available in their protected source workflows when authorized and are not duplicated into the interview packet.'
    )
  );
  return v_result;
end;
$$;

create or replace function app_private.current_staff_interview_packet_builder(p_application_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path=''
as $$
declare v_preview jsonb; v_history jsonb;
begin
  if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
  if not app_private.current_staff_can_view_application(p_application_id) then raise exception 'Not authorized for this applicant'; end if;
  v_preview:=app_private.assemble_pre_interview_packet(p_application_id);
  select coalesce(jsonb_agg(jsonb_build_object(
    'packetId',cp.id,'packetType',cp.packet_type,'version',cp.version,'status',cp.status,
    'ready',cp.ready,'createdAt',cp.created_at,'createdBy',ua.email
  ) order by cp.version desc),'[]'::jsonb) into v_history
  from app_private.credential_packets cp
  left join public.user_accounts ua on ua.id=cp.created_by
  where cp.application_id=p_application_id and cp.packet_type='pre_interview';
  return jsonb_build_object('canBuild',app_private.staff_can_build_interview_packet(p_application_id),'preview',v_preview,'history',v_history);
end;
$$;

create or replace function app_private.build_staff_interview_packet(p_application_id uuid)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_app public.credential_applications%rowtype;
  v_snapshot jsonb;
  v_version integer;
  v_packet app_private.credential_packets%rowtype;
begin
  if v_actor is null then raise exception 'Authentication required'; end if;
  if not app_private.staff_can_build_interview_packet(p_application_id) then raise exception 'Your role cannot build an interview packet for this applicant'; end if;

  select * into v_app from public.credential_applications where id=p_application_id for update;
  if v_app.id is null then raise exception 'Applicant not found'; end if;
  v_snapshot:=app_private.assemble_pre_interview_packet(p_application_id);
  select coalesce(max(cp.version),0)+1 into v_version from app_private.credential_packets cp where cp.application_id=p_application_id and cp.packet_type='pre_interview';

  insert into app_private.credential_packets(application_id,person_id,region_id,packet_type,version,status,ready,snapshot,created_by)
  values(v_app.id,v_app.person_id,coalesce(v_app.region_id,v_app.suggested_region_id),'pre_interview',v_version,'frozen',coalesce((v_snapshot->>'readyForInterview')::boolean,false),v_snapshot,v_actor)
  returning * into v_packet;

  insert into public.audit_events(person_id,application_id,actor_user_id,action,details)
  values(v_app.person_id,v_app.id,v_actor,'pre_interview_packet_built',jsonb_build_object('packetId',v_packet.id,'version',v_version,'ready',v_packet.ready));

  return jsonb_build_object('packetId',v_packet.id,'packetType',v_packet.packet_type,'version',v_packet.version,'status',v_packet.status,'ready',v_packet.ready,'createdAt',v_packet.created_at,'snapshot',v_packet.snapshot);
end;
$$;

create or replace function app_private.current_staff_interview_packet(p_packet_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path=''
as $$
declare v_packet app_private.credential_packets%rowtype;
begin
  if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
  select * into v_packet from app_private.credential_packets where id=p_packet_id and packet_type='pre_interview';
  if v_packet.id is null then return null; end if;
  if not app_private.current_staff_can_view_application(v_packet.application_id) then raise exception 'Not authorized for this packet'; end if;
  return jsonb_build_object(
    'packetId',v_packet.id,'applicationId',v_packet.application_id,'packetType',v_packet.packet_type,
    'version',v_packet.version,'status',v_packet.status,'ready',v_packet.ready,'createdAt',v_packet.created_at,
    'snapshot',v_packet.snapshot
  );
end;
$$;

create or replace function public.current_staff_interview_packet_builder(p_application_id uuid)
returns jsonb language sql stable set search_path=''
as $$ select app_private.current_staff_interview_packet_builder(p_application_id); $$;

create or replace function public.build_staff_interview_packet(p_application_id uuid)
returns jsonb language sql set search_path=''
as $$ select app_private.build_staff_interview_packet(p_application_id); $$;

create or replace function public.current_staff_interview_packet(p_packet_id uuid)
returns jsonb language sql stable set search_path=''
as $$ select app_private.current_staff_interview_packet(p_packet_id); $$;

revoke all on function app_private.packet_scrub_identifiers(jsonb) from public;
revoke all on function app_private.staff_can_build_interview_packet(uuid) from public;
revoke all on function app_private.assemble_pre_interview_packet(uuid) from public;
revoke all on function app_private.current_staff_interview_packet_builder(uuid) from public;
revoke all on function app_private.build_staff_interview_packet(uuid) from public;
revoke all on function app_private.current_staff_interview_packet(uuid) from public;
grant execute on function app_private.current_staff_interview_packet_builder(uuid) to authenticated;
grant execute on function app_private.build_staff_interview_packet(uuid) to authenticated;
grant execute on function app_private.current_staff_interview_packet(uuid) to authenticated;

revoke all on function public.current_staff_interview_packet_builder(uuid) from public,anon;
revoke all on function public.build_staff_interview_packet(uuid) from public,anon;
revoke all on function public.current_staff_interview_packet(uuid) from public,anon;
grant execute on function public.current_staff_interview_packet_builder(uuid) to authenticated;
grant execute on function public.build_staff_interview_packet(uuid) to authenticated;
grant execute on function public.current_staff_interview_packet(uuid) to authenticated;
