-- Verified external destinations for remaining applicant requirements in Pathway 2026.1 r2.
-- These are external/manual requirements, so applicant action pages do not self-complete them.

do $$
declare
  v_draft uuid;
  v_unique uuid;
  v_beneficiary uuid;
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

  select st.id into v_unique
  from public.pathway_steps st
  join public.pathway_sections ps on ps.id=st.pathway_section_id
  where ps.pathway_version_id=v_draft
    and ps.section_key='information_forms'
    and st.step_key='uniquely_you';

  select st.id into v_beneficiary
  from public.pathway_steps st
  join public.pathway_sections ps on ps.id=st.pathway_section_id
  where ps.pathway_version_id=v_draft
    and ps.section_key='information_forms'
    and st.step_key='life_beneficiary';

  if v_unique is null then raise exception 'Uniquely You pathway step not found'; end if;
  if v_beneficiary is null then raise exception 'Life Beneficiary pathway step not found'; end if;

  delete from public.pathway_step_blocks
  where pathway_step_id in (v_unique,v_beneficiary);

  update public.pathway_steps
  set
    title='Take your "Uniquely You Profiler"',
    description='Complete the current Uniquely You online profile. It combines a spiritual-gifts profile with DISC personality-temperament results. Your credentialing team confirms this external requirement after your results are received.',
    step_type='assessment',
    requirement_mode='required',
    visibility_rule='{}'::jsonb,
    config=(coalesce(config,'{}'::jsonb)-'nativeRoute')||jsonb_build_object(
      'externalUrl','https://uniquelyyou.org/content/combining-16-spiritual-gifts-and-4-disc-personality-types-online-profile'
    ),
    updated_at=now()
  where id=v_unique;

  insert into public.pathway_step_blocks(pathway_step_id,block_type,content,sort_order)
  values
    (v_unique,'heading',jsonb_build_object('text','Uniquely You Profiler'),10),
    (v_unique,'paragraph',jsonb_build_object(
      'text','The Uniquely You Profiler is an online assessment that combines spiritual-gifts results with a DISC personality-temperament profile. Complete the profile on the Uniquely You site and keep the full report for your credentialing file.'
    ),20),
    (v_unique,'checklist',jsonb_build_object('items',jsonb_build_array(
      'Open the current Uniquely You online profile',
      'Complete the online questionnaires',
      'Save or download your complete results',
      'Follow your credentialing team’s instructions for returning the report'
    )),30),
    (v_unique,'link',jsonb_build_object(
      'url','https://uniquelyyou.org/content/combining-16-spiritual-gifts-and-4-disc-personality-types-online-profile',
      'label','Open the Uniquely You Profiler'
    ),40),
    (v_unique,'callout',jsonb_build_object(
      'title','External requirement',
      'text','This step is not marked complete just because the website was opened. Your credentialing team confirms completion after the required results are received.'
    ),50);

  update public.pathway_steps
  set
    title='Life Benefit Plan Beneficiary Form',
    description='Complete the current credentialing Life Benefit Plan beneficiary form through the secure National form. Sensitive beneficiary identification information is handled there and should not be uploaded into the regional credentialing file.',
    step_type='form',
    requirement_mode='required',
    visibility_rule='{}'::jsonb,
    config=(coalesce(config,'{}'::jsonb)-'nativeRoute')||jsonb_build_object(
      'externalUrl','https://form.jotform.com/240046031179145'
    ),
    updated_at=now()
  where id=v_beneficiary;

  insert into public.pathway_step_blocks(pathway_step_id,block_type,content,sort_order)
  values
    (v_beneficiary,'heading',jsonb_build_object('text','Life Benefit Plan Beneficiary Form'),10),
    (v_beneficiary,'paragraph',jsonb_build_object(
      'text','Open Bible Churches provides a Life Benefit Plan for eligible credentialed ministers. Complete the beneficiary form so the National office has the information needed if the benefit is activated for your credential.'
    ),20),
    (v_beneficiary,'callout',jsonb_build_object(
      'title','Sensitive beneficiary information',
      'text','Complete this requirement only through the secure National form. Do not upload a copy of the completed form or beneficiary identification numbers into your regional credentialing file.'
    ),30),
    (v_beneficiary,'link',jsonb_build_object(
      'url','https://form.jotform.com/240046031179145',
      'label','Open the Life Benefit Plan form'
    ),40);

  perform app_private.record_pathway_admin_event(
    v_draft,
    'verified_external_destinations_added',
    jsonb_build_object(
      'steps',jsonb_build_array('information_forms/uniquely_you','information_forms/life_beneficiary'),
      'uniquelyYouSource','Current Uniquely You product page verified 2026-09-23',
      'beneficiarySource','Current credentialing Life Benefit Plan form verified in connected Jotform 2026-09-23',
      'completionMode','external/manual confirmation'
    )
  );
end;
$$;
