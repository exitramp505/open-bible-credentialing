-- New Ministers Orientation Part 3: How We Minister.
-- Six objective questions authored from the original orientation-video captions:
-- Mission Venture Plan: https://docs.google.com/document/d/1nM43qjMq-oqSthm1SxRPokLnE8C4Sj5v0h1tsqKOYzg/edit
-- Global Missions: https://docs.google.com/document/d/1C6EcNE2USHID7g0YdyVypzo3uNStoc0Lzx_MDx0WW_k/edit
-- Connections: https://docs.google.com/document/d/1HYBMS4aUpPcLEFnHubR8j-qE4XNjIRM7gQs4FUFeMSE/edit
-- These are transcript-based checks, not a claimed reconstruction of Pathwright's original quiz.
-- Existing videos, completion records, and applicant answers are not modified.
-- Requires 0092's private bank/grade RPC, 0093's frontend-aligned quiz coverage,
-- and a deployed frontend containing all nine lesson quiz keys.
do $$
begin
  if not exists (
    select 1 from public.pathway_versions v
    join public.pathway_sections ps on ps.pathway_version_id=v.id
    join public.pathway_steps st on st.pathway_section_id=ps.id
    where v.version_label='2026.1' and v.revision_number=2 and v.status='published'
      and ps.section_key='orientation_how_we_minister'
      and ps.is_enabled and ps.archived_at is null
      and st.step_key in ('mission_venture_plan','global_missions','connections')
      and st.is_enabled and st.archived_at is null
    group by v.id
    having count(distinct st.step_key)=3
  ) then
    raise exception 'Active 2026.1 revision 2 How We Minister videos are unavailable';
  end if;
end;
$$;

insert into app_private.pathway_lesson_quizzes(pathway_version_id,section_key,step_key,questions)
select v.id,'orientation_how_we_minister','mission_venture_plan',
$quiz$[
  {
    "id": "mvp_purpose",
    "type": "single_select",
    "prompt": "What is the primary purpose of Open Bible's Mission Venture Plan (MVP)?",
    "options": [
      {
        "id": "global_great_commission",
        "label": "To support Great Commission ministry through designated mission ventures"
      },
      {
        "id": "staff_salaries_only",
        "label": "To fund only the national office's staff salaries"
      },
      {
        "id": "local_buildings_only",
        "label": "To finance only local church buildings"
      },
      {
        "id": "replace_local_giving",
        "label": "To replace giving to a local church"
      }
    ],
    "correct": "global_great_commission"
  },
  {
    "id": "mvp_giving_avenues",
    "type": "multi_select",
    "prompt": "Which ways of supporting mission ventures through MVP are described in the lesson?",
    "options": [
      {
        "id": "individual",
        "label": "An individual's chosen mission ventures"
      },
      {
        "id": "church",
        "label": "A local church's MVP giving vision"
      },
      {
        "id": "region",
        "label": "A region's MVP giving priorities"
      },
      {
        "id": "only_national",
        "label": "Only a mandatory gift directed by the national office"
      }
    ],
    "correct": [
      "individual",
      "church",
      "region"
    ]
  }
]$quiz$::jsonb
from public.pathway_versions v
where v.version_label='2026.1' and v.revision_number=2 and v.status='published'
on conflict(pathway_version_id,section_key,step_key)
  do update set questions=excluded.questions,updated_at=now();

insert into app_private.pathway_lesson_quizzes(pathway_version_id,section_key,step_key,questions)
select v.id,'orientation_how_we_minister','global_missions',
$quiz$[
  {
    "id": "indigenous_church_goals",
    "type": "multi_select",
    "prompt": "What characteristics does Global Missions seek to develop in indigenous churches?",
    "options": [
      {
        "id": "self_supporting",
        "label": "Self-supporting"
      },
      {
        "id": "self_governing",
        "label": "Self-governing"
      },
      {
        "id": "self_propagating",
        "label": "Self-propagating"
      },
      {
        "id": "permanent_foreign_leadership",
        "label": "Permanently governed by foreign missionary leadership"
      }
    ],
    "correct": [
      "self_supporting",
      "self_governing",
      "self_propagating"
    ]
  },
  {
    "id": "global_missions_work",
    "type": "multi_select",
    "prompt": "Which activities are part of the threefold Global Missions focus described in the video?",
    "options": [
      {
        "id": "disciples",
        "label": "Making disciples"
      },
      {
        "id": "leaders",
        "label": "Developing leaders"
      },
      {
        "id": "churches",
        "label": "Planting churches"
      },
      {
        "id": "avoid_local_leaders",
        "label": "Avoiding the development of local leaders"
      }
    ],
    "correct": [
      "disciples",
      "leaders",
      "churches"
    ]
  }
]$quiz$::jsonb
from public.pathway_versions v
where v.version_label='2026.1' and v.revision_number=2 and v.status='published'
on conflict(pathway_version_id,section_key,step_key)
  do update set questions=excluded.questions,updated_at=now();

insert into app_private.pathway_lesson_quizzes(pathway_version_id,section_key,step_key,questions)
select v.id,'orientation_how_we_minister','connections',
$quiz$[
  {
    "id": "why_connect",
    "type": "single_select",
    "prompt": "Why does the Connections lesson emphasize communication among the Open Bible family?",
    "options": [
      {
        "id": "collaborate",
        "label": "To coordinate goals, roles, and plans and accomplish more together"
      },
      {
        "id": "replace_relationships",
        "label": "To replace local relationships with centralized announcements"
      },
      {
        "id": "avoid_partnership",
        "label": "To ensure each church works independently"
      },
      {
        "id": "limit_voices",
        "label": "To prevent credentialed ministers from contributing ideas"
      }
    ],
    "correct": "collaborate"
  },
  {
    "id": "communication_resources",
    "type": "multi_select",
    "prompt": "Which communication or learning resources are mentioned in the Connections lesson?",
    "options": [
      {
        "id": "current",
        "label": "The Current e-newsletter"
      },
      {
        "id": "message",
        "label": "The Message of the Open Bible publication"
      },
      {
        "id": "website",
        "label": "The Open Bible website"
      },
      {
        "id": "we_believe",
        "label": "We Believe: Core Truths for Christian Living"
      },
      {
        "id": "only_private_mail",
        "label": "A requirement to receive information only by private postal mail"
      }
    ],
    "correct": [
      "current",
      "message",
      "website",
      "we_believe"
    ]
  }
]$quiz$::jsonb
from public.pathway_versions v
where v.version_label='2026.1' and v.revision_number=2 and v.status='published'
on conflict(pathway_version_id,section_key,step_key)
  do update set questions=excluded.questions,updated_at=now();
