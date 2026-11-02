-- 0088: Replace the live Life Benefit Plan Jotform destination with the
-- applicant's secure in-app National-only form, preserving pathway order.
update public.pathway_steps step set
 config=(coalesce(step.config,'{}'::jsonb)-'externalUrl')||
   jsonb_build_object('nativeRoute','/me/beneficiary'),
 description='Complete and securely submit your Life Benefit Plan beneficiary designation inside Credentialing Pathway. Only the applicant and National Office can view these confidential answers.',
 updated_at=now()
from public.pathway_sections section
join public.pathway_versions version on version.id=section.pathway_version_id
where step.pathway_section_id=section.id and step.step_key='life_beneficiary'
 and version.status='published';

update public.pathway_step_blocks block set
 content=jsonb_build_object('url','/me/beneficiary','label','Open secure beneficiary form'),
 updated_at=now()
from public.pathway_steps step
join public.pathway_sections section on section.id=step.pathway_section_id
join public.pathway_versions version on version.id=section.pathway_version_id
where block.pathway_step_id=step.id and step.step_key='life_beneficiary'
 and block.block_type='link' and version.status='published';

update public.pathway_step_blocks block set
 content=jsonb_build_object(
   'title','Confidential National Office designation',
   'text','Complete the beneficiary form in your credentialing account. Only National Office accounts can access the submitted information; it is not included in regional packets.'),
 updated_at=now()
from public.pathway_steps step
join public.pathway_sections section on section.id=step.pathway_section_id
join public.pathway_versions version on version.id=section.pathway_version_id
where block.pathway_step_id=step.id and step.step_key='life_beneficiary'
 and block.block_type='callout' and version.status='published';
