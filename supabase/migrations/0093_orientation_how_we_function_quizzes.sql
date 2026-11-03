-- New Ministers Orientation: Part 2, How We Function.
-- Source: user's Pathwright screenshots (Governance, Partnership 1, Partnership 2).
-- Video blocks and any previously completed applicant records remain untouched.
-- Governance and Partnership 2 preserve the screenshot choices. Partnership 1
-- replaces two lengthy, all-or-most-true checklists with concise comprehension
-- checks including plausible incorrect choices; the learning objectives remain.
-- Each question is automatically graded with a private answer key.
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
    "id": "credentialing_privileges",
    "type": "multi_select",
    "prompt": "Which of these are meaningful benefits of belonging to the Open Bible family?",
    "options": [
      {
        "id": "mission",
        "label": "Joining a shared mission of making disciples, developing leaders, and multiplying churches"
      },
      {
        "id": "relationships",
        "label": "Supportive relationships with ministers and churches"
      },
      {
        "id": "accountability",
        "label": "Caring leadership, accountability, and practical support"
      },
      {
        "id": "training",
        "label": "Opportunities for ongoing learning and ministerial development"
      },
      {
        "id": "salary",
        "label": "A guaranteed salary from the national office"
      },
      {
        "id": "independence",
        "label": "Freedom from all accountability to the wider church"
      }
    ],
    "correct": [
      "mission",
      "relationships",
      "accountability",
      "training"
    ]
  },
  {
    "id": "credentialing_responsibilities",
    "type": "multi_select",
    "prompt": "Which commitments are expected of a credentialed Open Bible minister?",
    "options": [
      {
        "id": "prayer",
        "label": "A faithful life of prayer and doctrinal integrity"
      },
      {
        "id": "cooperation",
        "label": "A cooperative spirit and healthy relationships"
      },
      {
        "id": "participation",
        "label": "Meaningful participation in the life and mission of Open Bible"
      },
      {
        "id": "stewardship",
        "label": "Responsible leadership, governance, and giving"
      },
      {
        "id": "no_oversight",
        "label": "Avoiding accountability to other ministers or church leaders"
      },
      {
        "id": "no_growth",
        "label": "Declining opportunities for continued learning or ministry growth"
      }
    ],
    "correct": [
      "prayer",
      "cooperation",
      "participation",
      "stewardship"
    ]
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
