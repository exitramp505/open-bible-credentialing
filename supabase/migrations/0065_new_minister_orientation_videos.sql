-- New Ministers Orientation content and verified Vimeo links.
-- Uses the "New Minister Video Links" Google Doc supplied 2026-09-24.
-- The two orientation overview steps that have no supplied video are native content lessons.
-- This migration updates the unpublished Pathway 2026.1 correction draft only.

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
    and st.step_key in (
      'new_minister_orientation',
      'mission_vision_values',
      'heritage_horizons',
      'we_believe',
      'governance',
      'partnership_1',
      'partnership_2',
      'mission_venture_plan',
      'global_missions',
      'connections'
    );

  update public.pathway_steps st
  set
    step_type='content',
    description='Begin the New Ministers Orientation and see how the orientation series is organized.',
    updated_at=now()
  from public.pathway_sections ps
  where st.pathway_section_id=ps.id
    and ps.pathway_version_id=v_draft
    and st.step_key='new_minister_orientation';

  update public.pathway_steps st
  set
    step_type='content',
    description='Review the current Open Bible mission, vision, and MULTIPLY core values.',
    updated_at=now()
  from public.pathway_sections ps
  where st.pathway_section_id=ps.id
    and ps.pathway_version_id=v_draft
    and st.step_key='mission_vision_values';

  -- Orientation overview.
  with target as (
    select st.id
    from public.pathway_steps st
    join public.pathway_sections ps on ps.id=st.pathway_section_id
    where ps.pathway_version_id=v_draft
      and st.step_key='new_minister_orientation'
  )
  insert into public.pathway_step_blocks(pathway_step_id,block_type,content,sort_order)
  select target.id,v.block_type,v.content,v.sort_order
  from target
  cross join (values
    ('heading'::text,jsonb_build_object('text','New Ministers Orientation'),10),
    ('paragraph',jsonb_build_object(
      'text','This orientation introduces the Open Bible family you are joining as a credentialed minister. The lessons are grouped around who we are, how we function together, and how we minister locally and globally.'
    ),20),
    ('checklist',jsonb_build_object('items',jsonb_build_array(
      'Who We Are — mission, vision, values, heritage, and beliefs',
      'How We Function — governance and partnership',
      'How We Minister — mission venture planning, global missions, and connection'
    )),30),
    ('callout',jsonb_build_object(
      'title','Complete the orientation in order',
      'text','Work through the orientation lessons in sequence. Each video lesson can be marked complete after you have watched it.'
    ),40),
    ('acknowledgement',jsonb_build_object(
      'text','I am ready to begin the New Ministers Orientation.',
      'buttonLabel','Mark complete & continue'
    ),50)
  ) as v(block_type,content,sort_order);

  -- Current mission, vision, and values.
  with target as (
    select st.id
    from public.pathway_steps st
    join public.pathway_sections ps on ps.id=st.pathway_section_id
    where ps.pathway_version_id=v_draft
      and st.step_key='mission_vision_values'
  )
  insert into public.pathway_step_blocks(pathway_step_id,block_type,content,sort_order)
  select target.id,v.block_type,v.content,v.sort_order
  from target
  cross join (values
    ('heading'::text,jsonb_build_object('text','Mission, Vision & Values'),10),
    ('paragraph',jsonb_build_object(
      'text','Open Bible Churches exists to globally make disciples, develop leaders, and multiply churches.'
    ),20),
    ('paragraph',jsonb_build_object(
      'text','Our vision is to see life-giving, disciple-making, Spirit-empowered Open Bible churches in every state and 100 countries around the world, marked by a missional mindset, a multiplying priority, and a mobilizing commitment.'
    ),30),
    ('heading',jsonb_build_object('text','MULTIPLY Core Values'),40),
    ('checklist',jsonb_build_object('items',jsonb_build_array(
      'M — Ministers Matter',
      'U — Unity of Vision & Unity in our Diversity',
      'L — Local Church Empowered',
      'T — Training & Leadership Development',
      'I — Intimacy with God and the Fellowship of the Holy Spirit',
      'P — Progress Over Preservation',
      'L — Loving People Locally & Globally',
      'Y — Younger Generation Priority'
    )),50),
    ('link',jsonb_build_object(
      'url','https://www.openbible.org/about/who-we-are',
      'label','Read more about who we are'
    ),60),
    ('acknowledgement',jsonb_build_object(
      'text','I have reviewed Open Bible’s mission, vision, and core values.',
      'buttonLabel','Mark complete & continue'
    ),70)
  ) as v(block_type,content,sort_order);

  -- Verified Vimeo orientation videos.
  with video_source(step_key,label,url) as (
    values
      ('heritage_horizons','Heritage & Horizons','https://vimeo.com/362337311/d87e85004a?fl=pl&fe=vl'),
      ('we_believe','We Believe','https://vimeo.com/362368460/04222b9ce5?fl=pl&fe=vl'),
      ('governance','Governance','https://vimeo.com/362334337/d99e949fa2?f'),
      ('partnership_1','Partnership 1','https://vimeo.com/362352135/c5f49b468e?fl=pl&fe=vl'),
      ('partnership_2','Partnership 2','https://vimeo.com/360876514/5dc73305f3?fl=pl&fe=vl'),
      ('mission_venture_plan','Mission Venture Plan','https://vimeo.com/362345416/3f8ab89b31?fl=pl&fe=vl'),
      ('global_missions','Global Missions','https://vimeo.com/362330284/d7514b6d42?fl=pl&fe=vl'),
      ('connections','Connection','https://vimeo.com/362643174/20fcb3f5e1?fl=pl&fe=vl')
  ),
  target as (
    select st.id,st.step_key,video_source.label,video_source.url
    from public.pathway_steps st
    join public.pathway_sections ps on ps.id=st.pathway_section_id
    join video_source on video_source.step_key=st.step_key
    where ps.pathway_version_id=v_draft
  )
  insert into public.pathway_step_blocks(pathway_step_id,block_type,content,sort_order)
  select id,'video',jsonb_build_object('url',url,'label',label||' Orientation'),10
  from target
  union all
  select id,'acknowledgement',jsonb_build_object(
    'text','I have watched the '||label||' orientation video.',
    'buttonLabel','Mark complete & continue'
  ),20
  from target;

  perform app_private.record_pathway_admin_event(
    v_draft,
    'new_minister_orientation_videos_added',
    jsonb_build_object(
      'sourceDocument','https://docs.google.com/document/d/16OYXcVmGsvwbhrC_hZM0HojyOIdP9w--InbAvZCkHYg/edit',
      'verifiedVideoCount',8,
      'contentOnlySteps',jsonb_build_array('new_minister_orientation','mission_vision_values')
    )
  );
end;
$$;
