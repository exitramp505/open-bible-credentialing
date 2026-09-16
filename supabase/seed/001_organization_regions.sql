-- Stable ids so application code and tests can refer to East without hardcoding names in PKs.

insert into public.organizations (id, code, name)
values ('00000000-0000-4000-8000-000000000001', 'open_bible_churches', 'Open Bible Churches')
on conflict (code) do nothing;

insert into public.regions (id, organization_id, code, name, application_display_prefix, is_onboarded)
values
  ('00000000-0000-4000-8000-000000000011', '00000000-0000-4000-8000-000000000001', 'east', 'Open Bible East', 'OBE', true),
  ('00000000-0000-4000-8000-000000000012', '00000000-0000-4000-8000-000000000001', 'pacific', 'Open Bible Pacific', 'PACIFIC', false),
  ('00000000-0000-4000-8000-000000000013', '00000000-0000-4000-8000-000000000001', 'central', 'Open Bible Central', 'CENTRAL', false),
  ('00000000-0000-4000-8000-000000000014', '00000000-0000-4000-8000-000000000001', 'mountain_plains', 'Open Bible Mountain Plains', 'MOUNTAIN_PLAINS', false),
  ('00000000-0000-4000-8000-000000000015', '00000000-0000-4000-8000-000000000001', 'southeast', 'Open Bible Southeast', 'SOUTHEAST', false)
on conflict (code) do nothing;

-- Only East `OBE` is an official prefix. Other prefixes are the Region code until those Regions onboard (Open Question 28).

insert into public.roles (key, name) values
  ('advocate', 'New Credentialed Ministers Advocate'),
  ('district_director', 'District Director'),
  ('red', 'Regional Executive Director'),
  ('credentialing_manager', 'Credentialing Manager'),
  ('doctrinal_reviewer', 'Doctrinal Reviewer'),
  ('interview_coordinator', 'Interview Coordinator'),
  ('regional_administrator', 'Regional Administrator'),
  ('national_administrator', 'National Administrator')
on conflict (key) do nothing;

insert into public.credential_types (code, name, pipeline_alias, doctrine_pass_percent, applicant_may_self_start)
values
  ('specialized_ministerial_license', 'Specialized Ministerial License', 'Specialized', null, false),
  ('ministerial_license', 'Ministerial License', 'Level 1', 70.00, true),
  ('certified_ministerial_license', 'Certified Ministerial License', 'Level 2', 80.00, false),
  ('ordination', 'Ordination', 'Ordination', null, false)
on conflict (code) do nothing;
