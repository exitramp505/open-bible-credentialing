-- Refresh the Pathway 2026.1 credential-level learning content with current Open Bible East information.
-- This updates the existing correction draft only and does not publish it.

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
    and ps.section_key='pathway_to_credentials'
    and st.step_key='credential_levels';

  with target as (
    select st.id
    from public.pathway_steps st
    join public.pathway_sections ps on ps.id=st.pathway_section_id
    where ps.pathway_version_id=v_draft
      and ps.section_key='pathway_to_credentials'
      and st.step_key='credential_levels'
  )
  insert into public.pathway_step_blocks(pathway_step_id,block_type,content,sort_order)
  select target.id,v.block_type,v.content,v.sort_order
  from target
  cross join (values
    ('heading'::text,jsonb_build_object('text','Levels of Credentials'),10),
    ('paragraph',jsonb_build_object('text','Open Bible East currently recognizes four credential levels. Your Regional Executive Director will determine the appropriate starting level based on your ministry experience, education, and the role for which you are being credentialed.'),20),

    ('heading',jsonb_build_object('text','Ministerial License'),30),
    ('paragraph',jsonb_build_object('text','The Ministerial License is the entry-level credential for those beginning in ministry. Open Bible East expects foundational preparation in spiritual growth and Christian living. INSTE Discipleship 1 and 2, or equivalent approved training, can meet this educational requirement.'),40),

    ('heading',jsonb_build_object('text','Certified Ministerial License'),50),
    ('paragraph',jsonb_build_object('text','The Certified Ministerial License is for pastors and ministry leaders who are ready for expanded ministry responsibility. It requires additional education beyond the Ministerial License, including New Testament Survey, Old Testament Survey, Hermeneutics, and Homiletics. Open Bible East can help applicants identify approved ways to complete these requirements.'),60),

    ('heading',jsonb_build_object('text','Ordination'),70),
    ('paragraph',jsonb_build_object('text','Ordination is the highest level of Open Bible ministerial credentialing. Open Bible East requires the previous credentialing preparation plus at least three years of active ministry experience as an Open Bible minister, together with demonstrated leadership and ministerial effectiveness.'),80),

    ('heading',jsonb_build_object('text','Specialized License'),90),
    ('paragraph',jsonb_build_object('text','A Specialized License is available for certain ministry roles that require specific approval. Regional leadership will determine when this credential level is the appropriate fit.'),100),

    ('callout',jsonb_build_object(
      'title','Education is evaluated with you',
      'text','You do not have to attend a traditional Bible college to pursue credentials. Open Bible East recognizes multiple educational pathways and evaluates ministry-school certificates, online Bible programs, and other training on a case-by-case basis.'
    ),110),

    ('link',jsonb_build_object(
      'url','https://www.openbibleeast.org/credentials',
      'label','View current Open Bible East credentialing information'
    ),120),

    ('acknowledgement',jsonb_build_object(
      'text','I understand that my credential level and any remaining education requirements will be determined through the credentialing process.',
      'buttonLabel','Mark complete & continue'
    ),130)
  ) as v(block_type,content,sort_order);

  insert into public.pathway_admin_events(pathway_version_id,actor_user_id,action,details)
  values(
    v_draft,
    null,
    'credential_levels_content_refreshed',
    jsonb_build_object(
      'source','Open Bible East public credentialing information reviewed 2026-09-23',
      'credentialLevels',jsonb_build_array(
        'Ministerial License',
        'Certified Ministerial License',
        'Ordination',
        'Specialized License'
      )
    )
  );
end;
$$;
