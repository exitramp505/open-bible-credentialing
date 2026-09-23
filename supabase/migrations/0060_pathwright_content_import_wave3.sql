-- Pathwright/current-platform content migration wave 3.
-- Fills two remaining non-video learning steps in the unpublished Pathway 2026.1 correction draft.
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
      (ps.section_key='open_bible_east' and st.step_key='pioneering_new_churches')
      or
      (ps.section_key='whats_next' and st.step_key='approval_process')
    );

  -- Open Bible East / Pioneering New Churches.
  with target as (
    select st.id
    from public.pathway_steps st
    join public.pathway_sections ps on ps.id=st.pathway_section_id
    where ps.pathway_version_id=v_draft
      and ps.section_key='open_bible_east'
      and st.step_key='pioneering_new_churches'
  )
  insert into public.pathway_step_blocks(pathway_step_id,block_type,content,sort_order)
  select target.id,v.block_type,v.content,v.sort_order
  from target
  cross join (values
    ('heading'::text,jsonb_build_object('text','Pioneering New Churches'),10),
    ('paragraph',jsonb_build_object('text','Open Bible East is committed to multiplying disciples, leaders, and churches. The East region participates in Open Bible’s Church Multiplication Collective and works to help churches and leaders pioneer new Gospel works in communities across the region.'),20),
    ('paragraph',jsonb_build_object('text','Multiplication is broader than one church-planting model. Some leaders may launch a new church, while others help a sending church multiply through missional communities, micro churches, multi-community expressions, partnerships, coaching, or other contextual approaches.'),30),
    ('heading',jsonb_build_object('text','How Open Bible East supports multiplication'),40),
    ('checklist',jsonb_build_object('items',jsonb_build_array(
      'Discernment and vision conversations',
      'Planter and team assessment',
      'Practical church-planting training',
      'Mentorship and coaching',
      'Fundraising and resource guidance',
      'Governance and sending-church partnership',
      'Connections with national and regional multiplication networks'
    )),50),
    ('callout',jsonb_build_object(
      'title','You do not have to be a church planter to live sent',
      'text','Every credentialed minister can help cultivate a multiplying culture by making disciples, developing leaders, strengthening churches, and supporting pioneers. If God is stirring you toward starting a new work, Open Bible East can help you discern the next step.'
    ),60),
    ('link',jsonb_build_object(
      'url','https://www.openbibleeast.org/church-planting',
      'label','Explore church multiplication with Open Bible East'
    ),70),
    ('acknowledgement',jsonb_build_object(
      'text','I understand that multiplication is part of Open Bible East’s mission and that support is available for leaders exploring a new Gospel work.',
      'buttonLabel','Mark complete & continue'
    ),80)
  ) as v(block_type,content,sort_order);

  -- What's Next / Approval Process.
  with target as (
    select st.id
    from public.pathway_steps st
    join public.pathway_sections ps on ps.id=st.pathway_section_id
    where ps.pathway_version_id=v_draft
      and ps.section_key='whats_next'
      and st.step_key='approval_process'
  )
  insert into public.pathway_step_blocks(pathway_step_id,block_type,content,sort_order)
  select target.id,v.block_type,v.content,v.sort_order
  from target
  cross join (values
    ('heading'::text,jsonb_build_object('text','What happens after your pathway requirements are complete?'),10),
    ('paragraph',jsonb_build_object('text','Finishing the applicant requirements prepares your file for the final human-review stages of credentialing. Completion of the pathway does not by itself issue a credential.'),20),
    ('heading',jsonb_build_object('text','1. Credential interview'),30),
    ('paragraph',jsonb_build_object('text','When your file is ready, regional staff coordinates the credential interview. The interview team reviews your preparation, ministry calling, doctrine, character, and any areas that need clarification.'),40),
    ('heading',jsonb_build_object('text','2. Regional decision'),50),
    ('paragraph',jsonb_build_object('text','After the interview and completion review, the appropriate regional leadership records the regional decision. Additional information or follow-up may be requested before the file moves forward.'),60),
    ('heading',jsonb_build_object('text','3. National review'),70),
    ('paragraph',jsonb_build_object('text','Files approved regionally are submitted into the National credentialing stage. National administrators and the appropriate National credentialing authority review the packet and record the final decision.'),80),
    ('heading',jsonb_build_object('text','4. Credential issuance and next steps'),90),
    ('paragraph',jsonb_build_object('text','After final approval, the credential is recorded and issued through the appropriate Open Bible process. Regional staff will communicate recognition, orientation, mentoring, renewal, or other next steps that apply to your credential.'),100),
    ('callout',jsonb_build_object(
      'title','Human review remains part of the process',
      'text','The credentialing platform organizes your file and shows progress, but interviews, regional actions, and National decisions are made by the responsible Open Bible leaders.'
    ),110),
    ('acknowledgement',jsonb_build_object(
      'text','I understand that completing the applicant pathway prepares my file for interview and approval, but does not itself guarantee or issue a credential.',
      'buttonLabel','Mark complete & continue'
    ),120)
  ) as v(block_type,content,sort_order);

  insert into public.pathway_admin_events(pathway_version_id,actor_user_id,action,details)
  values(
    v_draft,
    null,
    'pathwright_content_imported',
    jsonb_build_object(
      'wave',3,
      'source','Open Bible East multiplication page plus current credentialing product guide reviewed 2026-09-23',
      'stepsImported',jsonb_build_array(
        'open_bible_east/pioneering_new_churches',
        'whats_next/approval_process'
      )
    )
  );
end;
$$;
