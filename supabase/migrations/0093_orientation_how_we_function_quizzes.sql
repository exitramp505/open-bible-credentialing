-- New Ministers Orientation: Part 2, How We Function.
-- Source: user's Pathwright screenshots (Governance, Partnership 1, Partnership 2).
-- Video blocks and any previously completed applicant records remain untouched.
-- Exact choice text and answer flags are preserved from the screenshots.
-- Objective questions are scored inside the existing protected quiz RPC; no staff grading.
do $$
begin
  if not exists(
    select 1 from public.pathway_versions v
    join public.pathway_sections ps on ps.pathway_version_id=v.id
    join public.pathway_steps st on st.pathway_section_id=ps.id
    where v.version_label='2026.1' and v.revision_number=2 and v.status='published'
      and ps.section_key='orientation_how_we_function' and ps.is_enabled and ps.archived_at is null
      and st.step_key in ('governance','partnership_1','partnership_2')
        and st.is_enabled and st.archived_at is null
    group by v.id
    having count(distinct st.step_key)=3
  ) then
    raise exception 'Active 2026.1 revision 2 How We Function videos are unavailable';
  end if;
end;
$$;

insert into app_private.pathway_lesson_quizzes(pathway_version_id,section_key,step_key,questions)
select v.id,'orientation_how_we_function','governance',
$quiz$[
  {
    "id":"national_board_responsibilities",
    "type":"multi_select",
    "prompt":"Which of these are responsibilities of Open Bible’s national board?",
    "options":[
      {"id":"purpose","label":"Oversee the purpose and mission of the Association"},
      {"id":"policies","label":"Establish policies, procedures, and regulations for the Association"},
      {"id":"regions","label":"Configure and oversee regions"},
      {"id":"appointments","label":"Appoint ministers to specific churches"},
      {"id":"credentials","label":"Review credential recommendations from regions"}
    ],
    "correct":["purpose","policies","regions","credentials"]
  }
]$quiz$::jsonb
from public.pathway_versions v
where v.version_label='2026.1' and v.revision_number=2 and v.status='published'
on conflict(pathway_version_id,section_key,step_key)
  do update set questions=excluded.questions,updated_at=now();

insert into app_private.pathway_lesson_quizzes(pathway_version_id,section_key,step_key,questions)
select v.id,'orientation_how_we_function','partnership_1',
$quiz$[
  {
    "id":"credentialing_privileges",
    "type":"multi_select",
    "prompt":"Select the privileges of becoming credentialed with Open Bible Churches.",
    "options":[
      {"id":"mission","label":"Ability to participate in a clear global mission"},
      {"id":"relationships","label":"Supportive relationships"},
      {"id":"covering","label":"Caring leadership covering and accountability"},
      {"id":"oversight","label":"Access to experienced oversight"},
      {"id":"training","label":"Access to diverse support and training"},
      {"id":"opportunities","label":"Varied ministry opportunities"},
      {"id":"voice","label":"Meaningful voice and vote"},
      {"id":"integrity","label":"Accountable financial integrity with your contributions"},
      {"id":"identity","label":"Recognized identity and covering"},
      {"id":"doctrine","label":"Balanced doctrine"}
    ],
    "correct":["mission","relationships","covering","oversight","training",
      "opportunities","voice","integrity","identity","doctrine"]
  },
  {
    "id":"credentialing_responsibilities",
    "type":"multi_select",
    "prompt":"Select the responsibilities of becoming credentialed with Open Bible Churches.",
    "options":[
      {"id":"community","label":"Participate in community, ecumenical, and inter-religious concerns."},
      {"id":"prayer","label":"Committed prayer"},
      {"id":"faithfulness","label":"Doctrinal faithfulness"},
      {"id":"identification","label":"Loyal identification"},
      {"id":"cooperation","label":"Cooperative spirit"},
      {"id":"relationships","label":"Healthy relationships"},
      {"id":"participation","label":"Conscientious participation"},
      {"id":"governance","label":"Responsibly govern"},
      {"id":"giving","label":"Consistent giving"}
    ],
    "correct":["prayer","faithfulness","identification","cooperation",
      "relationships","participation","governance","giving"]
  }
]$quiz$::jsonb
from public.pathway_versions v
where v.version_label='2026.1' and v.revision_number=2 and v.status='published'
on conflict(pathway_version_id,section_key,step_key)
  do update set questions=excluded.questions,updated_at=now();

insert into app_private.pathway_lesson_quizzes(pathway_version_id,section_key,step_key,questions)
select v.id,'orientation_how_we_function','partnership_2',
$quiz$[
  {
    "id":"bylaw_safeguards",
    "type":"multi_select",
    "prompt":"Select the safeguards of church bylaws.",
    "options":[
      {"id":"explanation","label":"Provides members and prospective members an explanation of how the church governs itself"},
      {"id":"no_conflict","label":"Insures the church will never have any conflict."},
      {"id":"resolution","label":"Provides appropriate channels for dealing with and resolving conflict"},
      {"id":"authority","label":"Helps to prevent leaders’ abuse of authority."},
      {"id":"affiliation","label":"Declares the church’s affiliation relationship with Open Bible Churches and commitment to operate according to the policies, procedures, and regulations of the Open Bible Manual."}
    ],
    "correct":["explanation","resolution","authority","affiliation"]
  }
]$quiz$::jsonb
from public.pathway_versions v
where v.version_label='2026.1' and v.revision_number=2 and v.status='published'
on conflict(pathway_version_id,section_key,step_key)
  do update set questions=excluded.questions,updated_at=now();
