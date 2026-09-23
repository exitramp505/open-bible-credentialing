-- Pathwright/current-platform content migration wave 2.
-- Continues filling the unpublished Pathway 2026.1 correction draft.
-- This migration deliberately does not publish the correction.

do $$
declare
  v_draft uuid;
begin
  select id into v_draft
  from public.pathway_versions
  where version_label='2026.1'
    and status='draft'
    and draft_kind='correction'
  order by revision_number desc
  limit 1;

  if v_draft is null then
    raise exception 'Pathway 2026.1 correction draft not found';
  end if;

  delete from public.pathway_step_blocks b
  using public.pathway_steps st, public.pathway_sections ps
  where b.pathway_step_id=st.id
    and st.pathway_section_id=ps.id
    and ps.pathway_version_id=v_draft
    and (
      (ps.section_key='our_statements' and st.step_key in ('official_statements','ministerial_standards'))
      or
      (ps.section_key='credential_application' and st.step_key='before_application')
      or
      (ps.section_key='doctrine' and st.step_key='prepare_doctrine')
    );

  -- Official Statements.
  with target as (
    select st.id
    from public.pathway_steps st
    join public.pathway_sections ps on ps.id=st.pathway_section_id
    where ps.pathway_version_id=v_draft
      and ps.section_key='our_statements'
      and st.step_key='official_statements'
  )
  insert into public.pathway_step_blocks(pathway_step_id,block_type,content,sort_order)
  select target.id,v.block_type,v.content,v.sort_order
  from target
  cross join (values
    ('heading'::text,jsonb_build_object('text','Official Statements'),10),
    ('paragraph',jsonb_build_object('text','Open Bible Churches uses Official Statements to express the association’s biblical convictions on important issues that require additional clarity beyond the Bylaws, Statement of Faith, and Ministerial Covenant of Ethics.'),20),
    ('paragraph',jsonb_build_object('text','Because these statements can be amended through the association’s established process, review the current Open Bible Manual rather than relying on an older printed copy or legacy Pathwright text.'),30),
    ('callout',jsonb_build_object(
      'title','Read the current statements',
      'text','Open the current Open Bible Manual and read the entire Official Statements section. Note any statement you would like to discuss with your regional credentialing team before completing the formal application.'
    ),40),
    ('link',jsonb_build_object(
      'url','https://www.openbible.org/resources/open-bible-manual',
      'label','Open the current Open Bible Manual'
    ),50),
    ('checklist',jsonb_build_object('items',jsonb_build_array(
      'Read every current Official Statement in the manual',
      'Identify any questions or concerns you want to discuss',
      'Complete the formal Official Statements affirmation in the ministerial application'
    )),60),
    ('acknowledgement',jsonb_build_object(
      'text','I have reviewed the current Official Statements and know that my formal affirmation is completed in the ministerial application.',
      'buttonLabel','Mark complete & continue'
    ),70)
  ) as v(block_type,content,sort_order);

  -- Ministerial Covenant of Ethics / ministerial standards.
  with target as (
    select st.id
    from public.pathway_steps st
    join public.pathway_sections ps on ps.id=st.pathway_section_id
    where ps.pathway_version_id=v_draft
      and ps.section_key='our_statements'
      and st.step_key='ministerial_standards'
  )
  insert into public.pathway_step_blocks(pathway_step_id,block_type,content,sort_order)
  select target.id,v.block_type,v.content,v.sort_order
  from target
  cross join (values
    ('heading'::text,jsonb_build_object('text','Ministerial Covenant of Ethics'),10),
    ('paragraph',jsonb_build_object('text','Open Bible’s Ministerial Covenant of Ethics describes the conduct expected of credentialed ministers. It applies biblical principles to personal and family life, ministry responsibilities, church relationships, and relationships with fellow ministers and Open Bible leadership.'),20),
    ('paragraph',jsonb_build_object('text','The covenant is not simply a learning resource. It is part of the standards attached to serving as an Open Bible minister, so read the current text carefully and raise questions before completing your formal application.'),30),
    ('heading',jsonb_build_object('text','Areas covered by the covenant'),40),
    ('checklist',jsonb_build_object('items',jsonb_build_array(
      'Personal spiritual life, family life, health, learning, and financial integrity',
      'Church relationships, preaching, counseling, confidentiality, and ministry responsibilities',
      'Integrity in financial and organizational practices',
      'Relationships with ministerial colleagues and Open Bible leadership',
      'Healthy conduct when entering, serving, or leaving ministry assignments'
    )),50),
    ('link',jsonb_build_object(
      'url','https://www.openbible.org/resources/open-bible-manual',
      'label','Read the current Ministerial Covenant of Ethics'
    ),60),
    ('callout',jsonb_build_object(
      'title','Formal subscription happens in the application',
      'text','The ministerial application is the source of truth for your formal subscription to the Ministerial Covenant of Ethics. This lesson is designed to make sure you have read and understood the current covenant first.'
    ),70),
    ('acknowledgement',jsonb_build_object(
      'text','I have reviewed the current Ministerial Covenant of Ethics and am ready to continue.',
      'buttonLabel','Mark complete & continue'
    ),80)
  ) as v(block_type,content,sort_order);

  -- Before the native ministerial application.
  with target as (
    select st.id
    from public.pathway_steps st
    join public.pathway_sections ps on ps.id=st.pathway_section_id
    where ps.pathway_version_id=v_draft
      and ps.section_key='credential_application'
      and st.step_key='before_application'
  )
  insert into public.pathway_step_blocks(pathway_step_id,block_type,content,sort_order)
  select target.id,v.block_type,v.content,v.sort_order
  from target
  cross join (values
    ('heading'::text,jsonb_build_object('text','Before you begin the application'),10),
    ('paragraph',jsonb_build_object('text','The Application for Ministerial Credentials is completed inside this credentialing platform. Your draft saves automatically as you work, so you can leave and return later without looking for a separate Save button.'),20),
    ('paragraph',jsonb_build_object('text','Give yourself enough time to answer carefully and accurately. Some questions ask for details about ministry history, education, family circumstances, and previous legal or conduct matters. When an explanation is requested, provide enough context for the credentialing team to understand your answer.'),30),
    ('heading',jsonb_build_object('text','What the application covers'),40),
    ('checklist',jsonb_build_object('items',jsonb_build_array(
      'Personal and contact information',
      'Church and spiritual background',
      'Ministry experience and previous credentials',
      'Education and ministry preparation',
      'Family information',
      'Previous criminal or civil liability disclosures',
      'Open Bible statements and ministerial standards',
      'Final agreements, authorizations, and certification'
    )),50),
    ('callout',jsonb_build_object(
      'title','You can come back later',
      'text','The application autosaves while it is still a draft. Once you submit it, your responses are sealed unless credentialing staff reopens the application for a correction.'
    ),60),
    ('acknowledgement',jsonb_build_object(
      'text','I understand what the application will ask for and am ready to begin.',
      'buttonLabel','Mark complete & continue'
    ),70)
  ) as v(block_type,content,sort_order);

  -- Doctrine assessment preparation.
  with target as (
    select st.id
    from public.pathway_steps st
    join public.pathway_sections ps on ps.id=st.pathway_section_id
    where ps.pathway_version_id=v_draft
      and ps.section_key='doctrine'
      and st.step_key='prepare_doctrine'
  )
  insert into public.pathway_step_blocks(pathway_step_id,block_type,content,sort_order)
  select target.id,v.block_type,v.content,v.sort_order
  from target
  cross join (values
    ('heading'::text,jsonb_build_object('text','Prepare for the Doctrine Assessment'),10),
    ('paragraph',jsonb_build_object('text','The doctrine assessment verifies doctrinal alignment with Open Bible Churches. The current assessment contains 21 objective questions and eight essay responses.'),20),
    ('heading',jsonb_build_object('text','Before you start'),30),
    ('checklist',jsonb_build_object('items',jsonb_build_array(
      'The assessment opens after your ministerial references are underway',
      'You have three hours once you start the assessment',
      'Your Bible is the only resource allowed during the assessment',
      'Choose one essay option in each of eight topics and answer in approximately one paragraph',
      'Answers save automatically while the assessment is in progress',
      'Complete the assessment alone and protect the confidentiality of the assessment'
    )),40),
    ('callout',jsonb_build_object(
      'title','Start only when you are ready',
      'text','The three-hour clock begins when you select Start assessment. If time expires, your saved work is submitted for review.'
    ),50),
    ('acknowledgement',jsonb_build_object(
      'text','I understand the doctrine assessment format and am ready to proceed when the assessment opens.',
      'buttonLabel','Mark complete & continue'
    ),60)
  ) as v(block_type,content,sort_order);

  insert into public.pathway_admin_events(pathway_version_id,actor_user_id,action,details)
  values(
    v_draft,
    null,
    'pathwright_content_imported',
    jsonb_build_object(
      'wave',2,
      'source','Current Open Bible Manual plus current credentialing-platform workflows reviewed 2026-09-23',
      'stepsImported',jsonb_build_array(
        'our_statements/official_statements',
        'our_statements/ministerial_standards',
        'credential_application/before_application',
        'doctrine/prepare_doctrine'
      )
    )
  );
end;
$$;
