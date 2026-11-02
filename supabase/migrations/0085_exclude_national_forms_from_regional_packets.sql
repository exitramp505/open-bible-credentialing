-- 0085: Security boundary. Regional packets never include National Office
-- SIT Waiver applications or Life Benefit Plan beneficiary information.
-- Existing frozen packets are sanitized in place because historical access
-- through packet, PDF, and interview committee snapshots is also sensitive.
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
    'interviewPreparation',jsonb_build_object(
      'instructions','Review the complete packet before the interview. Select questions based on areas requiring clarification and document committee notes separately.',
      'focusAreas',jsonb_build_array('Call and spiritual formation','Open Bible alignment','Doctrine and theological differences','Marriage and family','Integrity and financial stewardship','Ministry practice and leadership','Prior affiliations and references','Background or exception items requiring clarification'),
      'committeeNotes',''
    ),
    'privacy',jsonb_build_object(
      'excluded',jsonb_build_array('immigration/legal-status uploads','raw background-check report files','raw protected D&R interview payloads','SSN/TIN/tax and identity-document numbers','National-only SIT Waiver details','National-only Life Benefit beneficiary records'),
      'reason','These records remain available in their protected source workflows when authorized and are not duplicated into the interview packet.'
    )
  );
  return v_result;
end;
$$;

update app_private.credential_packets
set snapshot=(snapshot - 'sitWaiver' - 'lifeBeneficiary' - 'beneficiary')
where snapshot ?| array['sitWaiver','lifeBeneficiary','beneficiary'];

-- National-only records must never be selected from this table by regional users.
revoke all on app_private.sit_waiver_cases from public,anon,authenticated;
alter table app_private.sit_waiver_cases enable row level security;
