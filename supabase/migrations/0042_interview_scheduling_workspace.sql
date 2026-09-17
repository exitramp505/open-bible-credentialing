-- Chunk 4: credential interview scheduling and workspace.
-- This models the interview operating layer but intentionally stops before the
-- official Interview Report / Form 7.0 recommendation workflow.

create table if not exists app_private.interview_sessions (
  id uuid primary key default gen_random_uuid(),
  committee_id uuid not null unique references app_private.interview_committees(id) on delete cascade,
  application_id uuid not null references public.credential_applications(id) on delete cascade,
  person_id uuid not null references public.people(id) on delete cascade,
  region_id uuid references public.regions(id),
  status text not null default 'draft'
    check (status in ('draft','scheduled','in_progress','discussion_complete','cancelled')),
  scheduled_at timestamptz,
  timezone text not null default 'UTC',
  duration_minutes integer not null default 60 check (duration_minutes between 15 and 240),
  prep_minutes integer not null default 20 check (prep_minutes between 0 and 60),
  mode text not null default 'zoom' check (mode in ('zoom','in_person','hybrid','other')),
  meeting_url text,
  meeting_id text,
  passcode text,
  location text,
  waiting_room boolean not null default true,
  join_instructions text,
  applicant_prep jsonb not null default jsonb_build_object(
    'dressExplained',false,
    'durationExplained',false,
    'participantsExplained',false,
    'spouseInvited',false,
    'expectationsExplained',false,
    'nextStepsExplained',false,
    'questionsEncouraged',false,
    'prayedWithApplicant',false
  ),
  workspace_checklist jsonb not null default jsonb_build_object(
    'trainingReviewed',false,
    'packetReviewed',false,
    'questionsAssigned',false,
    'openBibleEventsCovered',false,
    'ministerialTithingSitCovered',false,
    'mvpGivingCovered',false,
    'churchFivePercentCovered',false,
    'applicantQuestionsInvited',false,
    'closedInPrayer',false,
    'committeeDeliberationCompleted',false
  ),
  started_at timestamptz,
  discussion_completed_at timestamptz,
  cancelled_at timestamptz,
  created_by_user_id uuid references public.user_accounts(id),
  created_by_member_id uuid references app_private.interview_committee_members(id),
  updated_by_user_id uuid references public.user_accounts(id),
  updated_by_member_id uuid references app_private.interview_committee_members(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists interview_sessions_application_idx on app_private.interview_sessions(application_id);
create index if not exists interview_sessions_person_idx on app_private.interview_sessions(person_id);
create index if not exists interview_sessions_region_idx on app_private.interview_sessions(region_id);
create index if not exists interview_sessions_created_by_user_idx on app_private.interview_sessions(created_by_user_id);
create index if not exists interview_sessions_created_by_member_idx on app_private.interview_sessions(created_by_member_id);
create index if not exists interview_sessions_updated_by_user_idx on app_private.interview_sessions(updated_by_user_id);
create index if not exists interview_sessions_updated_by_member_idx on app_private.interview_sessions(updated_by_member_id);
create index if not exists interview_sessions_scheduled_idx on app_private.interview_sessions(scheduled_at) where status='scheduled';

create table if not exists app_private.interview_question_bank (
  question_key text primary key,
  category_key text not null,
  category_label text not null,
  audience text not null default 'applicant' check (audience in ('applicant','spouse')),
  category_order integer not null,
  question_order integer not null,
  prompt text not null,
  active boolean not null default true,
  unique(category_key, question_order)
);

create table if not exists app_private.interview_question_assignments (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references app_private.interview_sessions(id) on delete cascade,
  question_key text references app_private.interview_question_bank(question_key),
  custom_prompt text,
  assigned_member_id uuid references app_private.interview_committee_members(id),
  sort_order integer not null default 0,
  created_by_user_id uuid references public.user_accounts(id),
  created_by_member_id uuid references app_private.interview_committee_members(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    (question_key is not null and nullif(trim(coalesce(custom_prompt,'')),'') is null)
    or
    (question_key is null and nullif(trim(coalesce(custom_prompt,'')),'') is not null)
  )
);

create unique index if not exists interview_question_assignment_bank_unique
  on app_private.interview_question_assignments(session_id,question_key)
  where question_key is not null;
create index if not exists interview_question_assignments_session_idx on app_private.interview_question_assignments(session_id);
create index if not exists interview_question_assignments_member_idx on app_private.interview_question_assignments(assigned_member_id);
create index if not exists interview_question_assignments_created_user_idx on app_private.interview_question_assignments(created_by_user_id);
create index if not exists interview_question_assignments_created_member_idx on app_private.interview_question_assignments(created_by_member_id);

revoke all on app_private.interview_sessions from public,anon,authenticated;
revoke all on app_private.interview_question_bank from public,anon,authenticated;
revoke all on app_private.interview_question_assignments from public,anon,authenticated;
grant select,insert,update,delete on app_private.interview_sessions to service_role;
grant select,insert,update,delete on app_private.interview_question_bank to service_role;
grant select,insert,update,delete on app_private.interview_question_assignments to service_role;

insert into app_private.interview_question_bank(question_key,category_key,category_label,audience,category_order,question_order,prompt)
values
('testimony_1','personal_testimony','Personal Testimony','applicant',1,1,'Describe briefly how you came to faith in Jesus.'),
('testimony_2','personal_testimony','Personal Testimony','applicant',1,2,'How have you used your testimony to shape your ministry?'),
('testimony_3','personal_testimony','Personal Testimony','applicant',1,3,'What past event or events have most shaped your faith and ministry today?'),
('calling_1','calling','Calling','applicant',2,1,'How did you know you were called to ministry?'),
('calling_2','calling','Calling','applicant',2,2,'If you could have any job or ministry assignment in the world, what would it be?'),
('family_1','family','Family','applicant',3,1,'Describe your family’s history in the church while you were growing up.'),
('family_2','family','Family','applicant',3,2,'How would you describe your current relationship with your parents?'),
('family_3','family','Family','applicant',3,3,'Did your family upbringing shape your current faith? If so, how?'),
('family_4','family','Family','applicant',3,4,'If you are married, how would you describe your relationship, both personal and in ministry?'),
('family_5','family','Family','applicant',3,5,'Tell us about your children and grandchildren.'),
('family_6','family','Family','applicant',3,6,'If you or your spouse were previously divorced, what were the circumstances of the divorce?'),
('family_7','family','Family','applicant',3,7,'Is your spouse or family supportive of your ministry? How do they feel about you applying for credentials with Open Bible Churches?'),
('education_1','education','Education','applicant',4,1,'Describe any formal education that has prepared you for ministry.'),
('education_2','education','Education','applicant',4,2,'Describe any informal education and experience that has prepared you for ministry.'),
('education_3','education','Education','applicant',4,3,'How do you continue to grow in your education?'),
('relationships_1','relationships','Key Relationships and Influences','applicant',5,1,'Who are some of your past and present mentors and how would you describe their influence on your life and ministry?'),
('relationships_2','relationships','Key Relationships and Influences','applicant',5,2,'Who are your favorite authors and why? Whose sermons do you listen to?'),
('relationships_3','relationships','Key Relationships and Influences','applicant',5,3,'How do you maintain influence outside the church?'),
('employment_1','employment','Employment History','applicant',6,1,'Describe any jobs you have had outside of the church.'),
('employment_2','employment','Employment History','applicant',6,2,'How has your past employment equipped you for ministry?'),
('ministry_1','ministry_history','Ministry History','applicant',7,1,'Describe the ministry in which you are currently involved.'),
('ministry_2','ministry_history','Ministry History','applicant',7,2,'If you were to stay in your present ministry assignment another five years, what would you like to see happen?'),
('ministry_3','ministry_history','Ministry History','applicant',7,3,'What is a valuable lesson you have learned from being in ministry?'),
('ministry_4','ministry_history','Ministry History','applicant',7,4,'Is there anything in your present place of ministry that has discouraged you?'),
('ministry_5','ministry_history','Ministry History','applicant',7,5,'How would you describe your preaching or teaching style?'),
('ministry_6','ministry_history','Ministry History','applicant',7,6,'Have you previously held credentials with another organization? If you no longer hold those credentials, explain why not.'),
('authority_1','authority','Authority — Response To and Use Of','applicant',8,1,'What role does authority play in your ministry?'),
('authority_2','authority','Authority — Response To and Use Of','applicant',8,2,'Describe a time when you had to exercise positional authority in your ministry.'),
('authority_3','authority','Authority — Response To and Use Of','applicant',8,3,'Who are the individuals or entities you are to be under?'),
('integrity_1','integrity','Character — Integrity','applicant',9,1,'Have you ever been convicted of a crime? If so, explain.'),
('integrity_2','integrity','Character — Integrity','applicant',9,2,'Do you feel you have practiced fairness in business dealings both in and outside the church?'),
('integrity_3','integrity','Character — Integrity','applicant',9,3,'Who are some of the people that you are presently accountable to?'),
('integrity_4','integrity','Character — Integrity','applicant',9,4,'What would you describe as a healthy work ethic?'),
('sexual_purity_1','sexual_purity','Character — Sexual Purity','applicant',10,1,'Describe your view of biblical sexuality.'),
('sexual_purity_2','sexual_purity','Character — Sexual Purity','applicant',10,2,'As a Bible teacher and pastoral counselor, how would you approach questions about homosexuality, transgender lifestyles, or couples living together outside of marriage?'),
('sexual_purity_3','sexual_purity','Character — Sexual Purity','applicant',10,3,'Do you struggle with maintaining sexual purity, including the viewing of pornography?'),
('money_1','money_management','Character — Money Management','applicant',11,1,'Have you had experience handling church budgets?'),
('money_2','money_management','Character — Money Management','applicant',11,2,'Do you have any outstanding personal debt? If so, describe.'),
('money_3','money_management','Character — Money Management','applicant',11,3,'Do you adhere to a budget in your personal finances?'),
('money_4','money_management','Character — Money Management','applicant',11,4,'What is your level of indebtedness?'),
('money_5','money_management','Character — Money Management','applicant',11,5,'Do you tithe regularly?'),
('theology_1','theological_alignment','Theological Alignment','applicant',12,1,'Do you believe that your doctrinal beliefs line up with those of Open Bible Churches?'),
('theology_2','theological_alignment','Theological Alignment','applicant',12,2,'Have you been baptized in the Holy Spirit?'),
('theology_3','theological_alignment','Theological Alignment','applicant',12,3,'What do you believe is the purpose of a local church body or congregation?'),
('theology_4','theological_alignment','Theological Alignment','applicant',12,4,'How would you describe the process of salvation?'),
('theology_5','theological_alignment','Theological Alignment','applicant',12,5,'Could you lead and serve in a church if its doctrines or emphasis are different from yours? If so, how?'),
('emotional_1','mental_emotional_health','Mental / Emotional Health','applicant',13,1,'How do you maintain your spiritual and emotional health?'),
('emotional_2','mental_emotional_health','Mental / Emotional Health','applicant',13,2,'What are some of your hobbies?'),
('emotional_3','mental_emotional_health','Mental / Emotional Health','applicant',13,3,'Discuss your work habits in allocation of time, including the preservation of personal and family time.'),
('physical_1','physical_health','Physical Health','applicant',14,1,'Describe your current physical health.'),
('physical_2','physical_health','Physical Health','applicant',14,2,'What are you currently doing to remain physically healthy?'),
('substance_1','substance_use','History of Substance Use / Abuse','applicant',15,1,'Do you have a history of substance abuse in your family?'),
('substance_2','substance_use','History of Substance Use / Abuse','applicant',15,2,'Have you ever used any illegal substances? Are you currently using any illegal substances?'),
('substance_3','substance_use','History of Substance Use / Abuse','applicant',15,3,'Open Bible Churches require credentialed ministers to refrain from use of alcohol, tobacco, and marijuana. Will this be a problem for you?'),
('people_1','people_skills','People Skills','applicant',16,1,'Would most people consider you a good listener?'),
('people_2','people_skills','People Skills','applicant',16,2,'How do you respond to conflict and criticism? Share a conflict that you were able to resolve.'),
('people_3','people_skills','People Skills','applicant',16,3,'How do you keep up with modern culture to stay relevant in ministry?'),
('disciplines_1','spiritual_disciplines','Spiritual Disciplines','applicant',17,1,'Describe your devotional life.'),
('disciplines_2','spiritual_disciplines','Spiritual Disciplines','applicant',17,2,'What role does worship play in your life?'),
('disciplines_3','spiritual_disciplines','Spiritual Disciplines','applicant',17,3,'What other spiritual disciplines do you employ in your own life?'),
('leadership_1','leadership','Leadership','applicant',18,1,'Which leadership skills come most naturally for you: vision, strategy, leading change, handling conflict or crisis, developing and releasing leaders, taking risks, systems, analysis, decision making, or creativity?'),
('leadership_2','leadership','Leadership','applicant',18,2,'What is your greatest leadership deficit?'),
('leadership_3','leadership','Leadership','applicant',18,3,'On a scale of 1 (low) to 10 (high), how effective are you with personal time management?'),
('spouse_1','spouse','Questions for the Applicant’s Spouse','spouse',19,1,'How would you feel about your spouse getting credentials with Open Bible Churches?'),
('spouse_2','spouse','Questions for the Applicant’s Spouse','spouse',19,2,'Describe the ways you support your spouse.'),
('spouse_3','spouse','Questions for the Applicant’s Spouse','spouse',19,3,'Explain how ministry has affected your family life.'),
('closing_1','closing','Closing Question','applicant',20,1,'What questions would you like to ask us?')
on conflict(question_key) do update set
  category_key=excluded.category_key,
  category_label=excluded.category_label,
  audience=excluded.audience,
  category_order=excluded.category_order,
  question_order=excluded.question_order,
  prompt=excluded.prompt,
  active=true;

create or replace function app_private.interview_workspace_guidance()
returns jsonb
language sql
immutable
security definer
set search_path=''
as $$
  select jsonb_build_object(
    'resourceKitUrl','https://drive.google.com/open?id=1lk5JBr_JAC9qdXrPsnBKcIoiXeQ8I9w7dxmwJAuyT1g',
    'preInterview',jsonb_build_array(
      'Review the frozen credential packet before the interview and identify areas that need clarification.',
      'Watch the current interview training video in the Credential Interview Committee Resource Kit if you are new to the process or need a refresh.',
      'Meet before the applicant joins to align as a committee and assign questions. The normal planning window is 20–30 minutes; actual schedules may use a shorter window.',
      'Use the question bank selectively. The current guideline recommends at least one or two questions from each category while avoiding repetition unless an application answer needs clarification.',
      'Plan for all committee members to participate in asking questions.'
    ),
    'duringInterview',jsonb_build_array(
      'Help the applicant relax before moving into potentially difficult questions.',
      'Look for clear, paragraph-length answers and use follow-up questions when clarification is needed.',
      'Avoid speechmaking, storytelling, or sermonizing by committee members; the purpose is to ask questions and listen.',
      'Observe both verbal and non-verbal responses.',
      'If a spouse is present, invite limited appropriate participation.',
      'Leave time for the applicant and spouse to ask questions.',
      'Cover participation in Open Bible events, ministerial tithing and SIT waiver when applicable, MVP giving, and the Open Bible church 5% program.',
      'Conclude the interview with prayer.'
    ),
    'afterInterview',jsonb_build_array(
      'After the applicant leaves, allow each committee member to share whether the applicant meets Open Bible qualifications and for which credential.',
      'Discuss any stipulations, follow-up issues, or concerns that should be included in the official recommendation.',
      'Maintain strict confidentiality.',
      'The official Credential Applicant Interview Report and recommendation are completed in the next workflow step.'
    ),
    'applicantPrep',jsonb_build_array(
      'Business-casual attire',
      'Expected interview length',
      'Who will participate in the interview',
      'Spouse participation is encouraged and welcomed',
      'The interview is primarily conversational and focused on getting to know the applicant',
      'What happens next: Regional Board action, National processing, and credential presentation',
      'Encourage the applicant to prepare questions',
      'Pray with the applicant before the interview'
    )
  );
$$;

create or replace function app_private.ensure_interview_session(
  p_committee_id uuid,
  p_actor_user_id uuid default null,
  p_actor_member_id uuid default null
)
returns app_private.interview_sessions
language plpgsql
security definer
set search_path=''
as $$
declare
  v_committee app_private.interview_committees%rowtype;
  v_session app_private.interview_sessions%rowtype;
begin
  select * into v_session from app_private.interview_sessions where committee_id=p_committee_id;
  if v_session.id is not null then return v_session; end if;

  select * into v_committee from app_private.interview_committees where id=p_committee_id;
  if v_committee.id is null then raise exception 'Interview committee not found'; end if;
  if v_committee.status='cancelled' then raise exception 'Interview committee is cancelled'; end if;

  insert into app_private.interview_sessions(
    committee_id,application_id,person_id,region_id,
    created_by_user_id,created_by_member_id,updated_by_user_id,updated_by_member_id
  ) values(
    v_committee.id,v_committee.application_id,v_committee.person_id,v_committee.region_id,
    p_actor_user_id,p_actor_member_id,p_actor_user_id,p_actor_member_id
  )
  returning * into v_session;
  return v_session;
end;
$$;

create or replace function app_private.interview_workspace_json(
  p_committee_id uuid,
  p_include_applicant_prep boolean default false
)
returns jsonb
language plpgsql
stable
security definer
set search_path=''
as $$
declare
  v_committee app_private.interview_committees%rowtype;
  v_session app_private.interview_sessions%rowtype;
  v_assignments jsonb := '[]'::jsonb;
  v_question_bank jsonb := '[]'::jsonb;
  v_coverage jsonb := '[]'::jsonb;
  v_readiness jsonb := '[]'::jsonb;
  v_meeting_details boolean := false;
  v_can_start boolean := false;
begin
  select * into v_committee from app_private.interview_committees where id=p_committee_id;
  if v_committee.id is null then return null; end if;

  select * into v_session from app_private.interview_sessions where committee_id=p_committee_id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'questionKey',q.question_key,
    'categoryKey',q.category_key,
    'categoryLabel',q.category_label,
    'audience',q.audience,
    'categoryOrder',q.category_order,
    'questionOrder',q.question_order,
    'prompt',q.prompt
  ) order by q.category_order,q.question_order),'[]'::jsonb)
  into v_question_bank
  from app_private.interview_question_bank q where q.active;

  if v_session.id is not null then
    select coalesce(jsonb_agg(jsonb_build_object(
      'assignmentId',a.id,
      'questionKey',a.question_key,
      'customPrompt',a.custom_prompt,
      'prompt',coalesce(q.prompt,a.custom_prompt),
      'categoryKey',coalesce(q.category_key,'custom'),
      'categoryLabel',coalesce(q.category_label,'Custom'),
      'audience',coalesce(q.audience,'applicant'),
      'assignedMemberId',a.assigned_member_id,
      'assignedMemberName',m.name,
      'sortOrder',a.sort_order
    ) order by a.sort_order,a.created_at),'[]'::jsonb)
    into v_assignments
    from app_private.interview_question_assignments a
    left join app_private.interview_question_bank q on q.question_key=a.question_key
    left join app_private.interview_committee_members m on m.id=a.assigned_member_id
    where a.session_id=v_session.id;

    select coalesce(jsonb_agg(jsonb_build_object(
      'categoryKey',x.category_key,'categoryLabel',x.category_label,'selectedCount',x.selected_count
    ) order by x.category_order),'[]'::jsonb)
    into v_coverage
    from (
      select q.category_key,q.category_label,min(q.category_order) category_order,count(a.id) selected_count
      from app_private.interview_question_bank q
      left join app_private.interview_question_assignments a
        on a.question_key=q.question_key and a.session_id=v_session.id
      where q.active and q.audience='applicant' and q.category_key<>'closing'
      group by q.category_key,q.category_label
    ) x;

    v_meeting_details:=case
      when v_session.mode='zoom' then nullif(trim(coalesce(v_session.meeting_url,'')),'') is not null
      when v_session.mode='in_person' then nullif(trim(coalesce(v_session.location,'')),'') is not null
      when v_session.mode='hybrid' then nullif(trim(coalesce(v_session.meeting_url,'')),'') is not null and nullif(trim(coalesce(v_session.location,'')),'') is not null
      else nullif(trim(coalesce(v_session.join_instructions,'')),'') is not null
    end;
  end if;

  v_can_start:=v_committee.status='ready'
    and v_session.id is not null
    and v_session.scheduled_at is not null
    and v_session.status in ('scheduled','draft')
    and v_meeting_details
    and coalesce((app_private.interview_committee_validation(v_committee.id)->>'valid')::boolean,false);

  v_readiness:=jsonb_build_array(
    jsonb_build_object('key','committee','label','Committee roster confirmed','complete',v_committee.status in ('ready','in_progress')),
    jsonb_build_object('key','schedule','label','Applicant interview date and time set','complete',v_session.id is not null and v_session.scheduled_at is not null),
    jsonb_build_object('key','meeting','label','Meeting / location details entered','complete',v_meeting_details,'blocking',true),
    jsonb_build_object('key','training','label','Committee training / resource kit reviewed','complete',coalesce((v_session.workspace_checklist->>'trainingReviewed')::boolean,false),'blocking',false),
    jsonb_build_object('key','packet','label','Frozen packet reviewed','complete',coalesce((v_session.workspace_checklist->>'packetReviewed')::boolean,false),'blocking',false),
    jsonb_build_object('key','questions','label','Interview questions planned and assigned','complete',jsonb_array_length(v_assignments)>0,'blocking',false)
  );

  return jsonb_build_object(
    'session',case when v_session.id is null then null else jsonb_build_object(
      'sessionId',v_session.id,
      'status',v_session.status,
      'scheduledAt',v_session.scheduled_at,
      'prepStartsAt',case when v_session.scheduled_at is null then null else v_session.scheduled_at-make_interval(mins=>v_session.prep_minutes) end,
      'timezone',v_session.timezone,
      'durationMinutes',v_session.duration_minutes,
      'prepMinutes',v_session.prep_minutes,
      'mode',v_session.mode,
      'meetingUrl',v_session.meeting_url,
      'meetingId',v_session.meeting_id,
      'passcode',v_session.passcode,
      'location',v_session.location,
      'waitingRoom',v_session.waiting_room,
      'joinInstructions',v_session.join_instructions,
      'applicantPrep',case when p_include_applicant_prep then v_session.applicant_prep else null end,
      'workspaceChecklist',v_session.workspace_checklist,
      'startedAt',v_session.started_at,
      'discussionCompletedAt',v_session.discussion_completed_at,
      'reportPending',v_session.status='discussion_complete'
    ) end,
    'questionBank',v_question_bank,
    'assignments',v_assignments,
    'categoryCoverage',v_coverage,
    'guidance',app_private.interview_workspace_guidance(),
    'readiness',v_readiness,
    'canStart',v_can_start,
    'officialReportAvailable',false
  );
end;
$$;

create or replace function app_private.staff_can_update_interview_applicant_prep(p_application_id uuid)
returns boolean
language sql
stable
security definer
set search_path=''
as $$
  with target as (
    select coalesce(a.region_id,a.suggested_region_id) region_id
    from public.credential_applications a where a.id=p_application_id
  )
  select app_private.current_staff_can_view_application(p_application_id)
    and exists(select 1 from target)
    and (
      app_private.user_is_national_admin()
      or app_private.staff_can_manage_interview_committee(p_application_id)
      or exists(select 1 from target t where app_private.user_has_role('advocate',t.region_id,null))
    );
$$;

create or replace function app_private.current_staff_interview_workspace(p_application_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path=''
as $$
declare
  v_committee app_private.interview_committees%rowtype;
begin
  if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
  if not app_private.current_staff_can_view_application(p_application_id) then raise exception 'Not authorized for this applicant'; end if;

  select * into v_committee
  from app_private.interview_committees
  where application_id=p_application_id and status<>'cancelled'
  order by created_at desc limit 1;

  return jsonb_build_object(
    'canManage',app_private.staff_can_manage_interview_committee(p_application_id),
    'canUpdateApplicantPrep',app_private.staff_can_update_interview_applicant_prep(p_application_id),
    'committee',case when v_committee.id is null then null else jsonb_build_object(
      'committeeId',v_committee.id,
      'status',v_committee.status,
      'readyAt',v_committee.ready_at
    ) end,
    'members',case when v_committee.id is null then '[]'::jsonb else app_private.interview_committee_members_json(v_committee.id) end,
    'workspace',case when v_committee.id is null then null else app_private.interview_workspace_json(v_committee.id,true) end
  );
end;
$$;

create or replace function app_private.apply_interview_schedule(
  p_committee_id uuid,
  p_payload jsonb,
  p_actor_user_id uuid default null,
  p_actor_member_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
  v_committee app_private.interview_committees%rowtype;
  v_session app_private.interview_sessions%rowtype;
  v_scheduled timestamptz;
  v_timezone text;
  v_duration integer;
  v_prep integer;
  v_mode text;
  v_meeting_url text;
begin
  select * into v_committee from app_private.interview_committees where id=p_committee_id for update;
  if v_committee.id is null then raise exception 'Interview committee not found'; end if;
  if v_committee.status in ('in_progress','completed','cancelled') then raise exception 'The interview schedule is locked in the committee’s current state'; end if;

  v_session:=app_private.ensure_interview_session(p_committee_id,p_actor_user_id,p_actor_member_id);
  if v_session.status in ('in_progress','discussion_complete','cancelled') then raise exception 'The interview schedule can no longer be changed'; end if;

  v_scheduled:=nullif(trim(coalesce(p_payload->>'scheduledAt','')),'')::timestamptz;
  v_timezone:=coalesce(nullif(trim(coalesce(p_payload->>'timezone','')),''),v_session.timezone,'UTC');
  v_duration:=coalesce(nullif(p_payload->>'durationMinutes','')::integer,v_session.duration_minutes,60);
  v_prep:=coalesce(nullif(p_payload->>'prepMinutes','')::integer,v_session.prep_minutes,20);
  v_mode:=coalesce(nullif(trim(coalesce(p_payload->>'mode','')),''),v_session.mode,'zoom');
  v_meeting_url:=nullif(trim(coalesce(p_payload->>'meetingUrl','')),'');

  if v_duration not between 15 and 240 then raise exception 'Interview duration must be between 15 and 240 minutes'; end if;
  if v_prep not between 0 and 60 then raise exception 'Committee prep time must be between 0 and 60 minutes'; end if;
  if v_mode not in ('zoom','in_person','hybrid','other') then raise exception 'Choose a valid interview mode'; end if;
  if v_meeting_url is not null and v_meeting_url !~* '^https?://' then raise exception 'Meeting link must use http or https'; end if;

  update app_private.interview_sessions set
    scheduled_at=v_scheduled,
    timezone=v_timezone,
    duration_minutes=v_duration,
    prep_minutes=v_prep,
    mode=v_mode,
    meeting_url=v_meeting_url,
    meeting_id=nullif(trim(coalesce(p_payload->>'meetingId','')),''),
    passcode=nullif(trim(coalesce(p_payload->>'passcode','')),''),
    location=nullif(trim(coalesce(p_payload->>'location','')),''),
    waiting_room=coalesce((p_payload->>'waitingRoom')::boolean,waiting_room),
    join_instructions=nullif(trim(coalesce(p_payload->>'joinInstructions','')),''),
    status=case when v_scheduled is not null and v_committee.status='ready' then 'scheduled' else 'draft' end,
    updated_by_user_id=p_actor_user_id,
    updated_by_member_id=p_actor_member_id,
    updated_at=now()
  where id=v_session.id;

  insert into app_private.interview_committee_events(committee_id,actor_user_id,actor_member_id,action,details)
  values(p_committee_id,p_actor_user_id,p_actor_member_id,'interview_schedule_saved',
    jsonb_build_object('scheduledAt',v_scheduled,'timezone',v_timezone,'durationMinutes',v_duration,'prepMinutes',v_prep,'mode',v_mode));

  return app_private.interview_workspace_json(p_committee_id,p_actor_user_id is not null);
end;
$$;

create or replace function app_private.apply_interview_applicant_prep(
  p_committee_id uuid,
  p_payload jsonb,
  p_actor_user_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
  v_session app_private.interview_sessions%rowtype;
  v_next jsonb;
  v_key text;
  v_allowed text[]:=array[
    'dressExplained','durationExplained','participantsExplained','spouseInvited',
    'expectationsExplained','nextStepsExplained','questionsEncouraged','prayedWithApplicant'
  ];
begin
  v_session:=app_private.ensure_interview_session(p_committee_id,p_actor_user_id,null);
  v_next:=v_session.applicant_prep;

  foreach v_key in array v_allowed loop
    if p_payload ? v_key then
      v_next:=jsonb_set(v_next,array[v_key],to_jsonb(coalesce((p_payload->>v_key)::boolean,false)),true);
    end if;
  end loop;

  update app_private.interview_sessions
  set applicant_prep=v_next,updated_by_user_id=p_actor_user_id,updated_at=now()
  where id=v_session.id;

  insert into app_private.interview_committee_events(committee_id,actor_user_id,action,details)
  values(p_committee_id,p_actor_user_id,'applicant_interview_prep_updated',jsonb_build_object('applicantPrep',v_next));

  return app_private.interview_workspace_json(p_committee_id,true);
end;
$$;

create or replace function app_private.apply_interview_question_plan(
  p_committee_id uuid,
  p_assignments jsonb,
  p_actor_user_id uuid default null,
  p_actor_member_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
  v_committee app_private.interview_committees%rowtype;
  v_session app_private.interview_sessions%rowtype;
  v_item jsonb;
  v_question text;
  v_custom text;
  v_member uuid;
  v_order integer:=0;
begin
  if jsonb_typeof(coalesce(p_assignments,'[]'::jsonb))<>'array' then raise exception 'Question plan must be a list'; end if;
  if jsonb_array_length(coalesce(p_assignments,'[]'::jsonb))>80 then raise exception 'Question plan is too large'; end if;

  select * into v_committee from app_private.interview_committees where id=p_committee_id for update;
  if v_committee.id is null then raise exception 'Interview committee not found'; end if;
  if v_committee.status in ('completed','cancelled') then raise exception 'The interview question plan is locked'; end if;

  v_session:=app_private.ensure_interview_session(p_committee_id,p_actor_user_id,p_actor_member_id);
  if v_session.status='discussion_complete' then raise exception 'The interview discussion is already complete'; end if;

  delete from app_private.interview_question_assignments where session_id=v_session.id;

  for v_item in select value from jsonb_array_elements(coalesce(p_assignments,'[]'::jsonb)) loop
    v_order:=v_order+1;
    v_question:=nullif(trim(coalesce(v_item->>'questionKey','')),'');
    v_custom:=nullif(trim(coalesce(v_item->>'customPrompt','')),'');
    v_member:=nullif(trim(coalesce(v_item->>'assignedMemberId','')),'')::uuid;

    if (v_question is null)=(v_custom is null) then raise exception 'Each planned question must use either a question-bank item or a custom prompt'; end if;
    if v_question is not null and not exists(select 1 from app_private.interview_question_bank where question_key=v_question and active) then
      raise exception 'Unknown interview question';
    end if;
    if v_custom is not null and length(v_custom)>1000 then raise exception 'Custom interview question is too long'; end if;
    if v_member is not null and not exists(
      select 1 from app_private.interview_committee_members
      where id=v_member and committee_id=p_committee_id and status='active'
    ) then raise exception 'Assigned interviewer is not an active member of this committee'; end if;

    insert into app_private.interview_question_assignments(
      session_id,question_key,custom_prompt,assigned_member_id,sort_order,created_by_user_id,created_by_member_id
    ) values(v_session.id,v_question,v_custom,v_member,v_order,p_actor_user_id,p_actor_member_id);
  end loop;

  update app_private.interview_sessions
  set workspace_checklist=jsonb_set(workspace_checklist,'{questionsAssigned}',to_jsonb(v_order>0),true),
      updated_by_user_id=p_actor_user_id,updated_by_member_id=p_actor_member_id,updated_at=now()
  where id=v_session.id;

  insert into app_private.interview_committee_events(committee_id,actor_user_id,actor_member_id,action,details)
  values(p_committee_id,p_actor_user_id,p_actor_member_id,'interview_question_plan_saved',jsonb_build_object('questionCount',v_order));

  return app_private.interview_workspace_json(p_committee_id,p_actor_user_id is not null);
end;
$$;

create or replace function app_private.apply_interview_checklist_item(
  p_committee_id uuid,
  p_key text,
  p_value boolean,
  p_actor_user_id uuid default null,
  p_actor_member_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
  v_session app_private.interview_sessions%rowtype;
  v_allowed text[]:=array[
    'trainingReviewed','packetReviewed','questionsAssigned','openBibleEventsCovered',
    'ministerialTithingSitCovered','mvpGivingCovered','churchFivePercentCovered',
    'applicantQuestionsInvited','closedInPrayer','committeeDeliberationCompleted'
  ];
begin
  if not (p_key=any(v_allowed)) then raise exception 'Unknown interview checklist item'; end if;
  v_session:=app_private.ensure_interview_session(p_committee_id,p_actor_user_id,p_actor_member_id);
  if v_session.status in ('discussion_complete','cancelled') then raise exception 'The interview checklist is locked'; end if;

  update app_private.interview_sessions
  set workspace_checklist=jsonb_set(workspace_checklist,array[p_key],to_jsonb(coalesce(p_value,false)),true),
      updated_by_user_id=p_actor_user_id,updated_by_member_id=p_actor_member_id,updated_at=now()
  where id=v_session.id;

  insert into app_private.interview_committee_events(committee_id,actor_user_id,actor_member_id,action,details)
  values(p_committee_id,p_actor_user_id,p_actor_member_id,'interview_checklist_updated',
    jsonb_build_object('key',p_key,'value',coalesce(p_value,false)));

  return app_private.interview_workspace_json(p_committee_id,p_actor_user_id is not null);
end;
$$;

create or replace function app_private.begin_interview_session(
  p_committee_id uuid,
  p_actor_user_id uuid default null,
  p_actor_member_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
  v_committee app_private.interview_committees%rowtype;
  v_session app_private.interview_sessions%rowtype;
  v_validation jsonb;
begin
  select * into v_committee from app_private.interview_committees where id=p_committee_id for update;
  if v_committee.id is null then raise exception 'Interview committee not found'; end if;
  if v_committee.status<>'ready' then raise exception 'The committee must be confirmed ready before the interview begins'; end if;

  v_validation:=app_private.interview_committee_validation(p_committee_id);
  if not coalesce((v_validation->>'valid')::boolean,false) then raise exception 'Committee requirements are not currently satisfied'; end if;

  select * into v_session from app_private.interview_sessions where committee_id=p_committee_id for update;
  if v_session.id is null or v_session.scheduled_at is null then raise exception 'Schedule the applicant interview before starting it'; end if;
  if v_session.status not in ('draft','scheduled') then raise exception 'The interview cannot be started in its current state'; end if;

  update app_private.interview_sessions
  set status='in_progress',started_at=coalesce(started_at,now()),
      updated_by_user_id=p_actor_user_id,updated_by_member_id=p_actor_member_id,updated_at=now()
  where id=v_session.id;
  update app_private.interview_committees
  set status='in_progress',updated_by=p_actor_user_id,updated_at=now()
  where id=p_committee_id;

  insert into app_private.interview_committee_events(committee_id,actor_user_id,actor_member_id,action,details)
  values(p_committee_id,p_actor_user_id,p_actor_member_id,'interview_started',jsonb_build_object('sessionId',v_session.id));

  insert into public.audit_events(person_id,application_id,actor_user_id,action,details)
  values(v_committee.person_id,v_committee.application_id,p_actor_user_id,'credential_interview_started',
    jsonb_build_object('committeeId',p_committee_id,'sessionId',v_session.id,'actorMemberId',p_actor_member_id));

  return app_private.interview_workspace_json(p_committee_id,p_actor_user_id is not null);
end;
$$;

create or replace function app_private.complete_interview_discussion(
  p_committee_id uuid,
  p_actor_user_id uuid default null,
  p_actor_member_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
  v_committee app_private.interview_committees%rowtype;
  v_session app_private.interview_sessions%rowtype;
begin
  select * into v_committee from app_private.interview_committees where id=p_committee_id for update;
  if v_committee.id is null then raise exception 'Interview committee not found'; end if;
  select * into v_session from app_private.interview_sessions where committee_id=p_committee_id for update;
  if v_session.id is null or v_session.status<>'in_progress' then raise exception 'The interview must be in progress before the discussion can be completed'; end if;

  update app_private.interview_sessions
  set status='discussion_complete',discussion_completed_at=now(),
      workspace_checklist=jsonb_set(workspace_checklist,'{committeeDeliberationCompleted}',to_jsonb(true),true),
      updated_by_user_id=p_actor_user_id,updated_by_member_id=p_actor_member_id,updated_at=now()
  where id=v_session.id;

  -- The interview is over, so participant packet links close immediately.
  -- The leader link remains active because Chunk 5 uses it to submit the official report.
  update app_private.interview_committee_access_tokens t
  set revoked_at=now()
  where t.revoked_at is null
    and t.member_id in (
      select m.id from app_private.interview_committee_members m
      where m.committee_id=p_committee_id and m.status='active' and not m.is_leader
    );

  -- The committee deliberately remains in_progress here. Chunk 5 will submit the
  -- official Interview Report and then close the committee.
  insert into app_private.interview_committee_events(committee_id,actor_user_id,actor_member_id,action,details)
  values(p_committee_id,p_actor_user_id,p_actor_member_id,'interview_discussion_complete',
    jsonb_build_object('sessionId',v_session.id,'officialReportPending',true));

  insert into public.audit_events(person_id,application_id,actor_user_id,action,details)
  values(v_committee.person_id,v_committee.application_id,p_actor_user_id,'credential_interview_discussion_complete',
    jsonb_build_object('committeeId',p_committee_id,'sessionId',v_session.id,'officialReportPending',true,'actorMemberId',p_actor_member_id));

  return app_private.interview_workspace_json(p_committee_id,p_actor_user_id is not null);
end;
$$;

create or replace function app_private.save_staff_interview_schedule(p_application_id uuid,p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare v_actor uuid:=(select auth.uid()); v_committee app_private.interview_committees%rowtype;
begin
  if v_actor is null then raise exception 'Authentication required'; end if;
  if not app_private.staff_can_manage_interview_committee(p_application_id) then raise exception 'Your role cannot schedule this interview'; end if;
  select * into v_committee from app_private.interview_committees where application_id=p_application_id and status<>'cancelled' order by created_at desc limit 1;
  if v_committee.id is null then raise exception 'Create the interview committee first'; end if;
  return app_private.apply_interview_schedule(v_committee.id,p_payload,v_actor,null);
end;
$$;

create or replace function app_private.save_staff_interview_applicant_prep(p_application_id uuid,p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare v_actor uuid:=(select auth.uid()); v_committee app_private.interview_committees%rowtype;
begin
  if v_actor is null then raise exception 'Authentication required'; end if;
  if not app_private.staff_can_update_interview_applicant_prep(p_application_id) then raise exception 'Your role cannot update applicant interview preparation'; end if;
  select * into v_committee from app_private.interview_committees where application_id=p_application_id and status<>'cancelled' order by created_at desc limit 1;
  if v_committee.id is null then raise exception 'Create the interview committee first'; end if;
  return app_private.apply_interview_applicant_prep(v_committee.id,p_payload,v_actor);
end;
$$;

create or replace function app_private.save_staff_interview_question_plan(p_application_id uuid,p_assignments jsonb)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare v_actor uuid:=(select auth.uid()); v_committee app_private.interview_committees%rowtype;
begin
  if v_actor is null then raise exception 'Authentication required'; end if;
  if not app_private.staff_can_manage_interview_committee(p_application_id) then raise exception 'Your role cannot update the interview question plan'; end if;
  select * into v_committee from app_private.interview_committees where application_id=p_application_id and status<>'cancelled' order by created_at desc limit 1;
  if v_committee.id is null then raise exception 'Create the interview committee first'; end if;
  return app_private.apply_interview_question_plan(v_committee.id,p_assignments,v_actor,null);
end;
$$;

create or replace function app_private.update_staff_interview_checklist(p_application_id uuid,p_key text,p_value boolean)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare v_actor uuid:=(select auth.uid()); v_committee app_private.interview_committees%rowtype;
begin
  if v_actor is null then raise exception 'Authentication required'; end if;
  if not app_private.staff_can_manage_interview_committee(p_application_id) then raise exception 'Your role cannot update the interview workspace'; end if;
  select * into v_committee from app_private.interview_committees where application_id=p_application_id and status<>'cancelled' order by created_at desc limit 1;
  if v_committee.id is null then raise exception 'Create the interview committee first'; end if;
  return app_private.apply_interview_checklist_item(v_committee.id,p_key,p_value,v_actor,null);
end;
$$;

create or replace function app_private.start_staff_interview(p_application_id uuid)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare v_actor uuid:=(select auth.uid()); v_committee app_private.interview_committees%rowtype;
begin
  if v_actor is null then raise exception 'Authentication required'; end if;
  if not app_private.staff_can_manage_interview_committee(p_application_id) then raise exception 'Your role cannot start this interview'; end if;
  select * into v_committee from app_private.interview_committees where application_id=p_application_id and status<>'cancelled' order by created_at desc limit 1;
  if v_committee.id is null then raise exception 'Create the interview committee first'; end if;
  return app_private.begin_interview_session(v_committee.id,v_actor,null);
end;
$$;

create or replace function app_private.complete_staff_interview_discussion(p_application_id uuid)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare v_actor uuid:=(select auth.uid()); v_committee app_private.interview_committees%rowtype;
begin
  if v_actor is null then raise exception 'Authentication required'; end if;
  if not app_private.staff_can_manage_interview_committee(p_application_id) then raise exception 'Your role cannot complete this interview discussion'; end if;
  select * into v_committee from app_private.interview_committees where application_id=p_application_id and status<>'cancelled' order by created_at desc limit 1;
  if v_committee.id is null then raise exception 'Create the interview committee first'; end if;
  return app_private.complete_interview_discussion(v_committee.id,v_actor,null);
end;
$$;

create or replace function app_private.server_leader_save_interview_schedule(p_token text,p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare v_access jsonb; v_leader app_private.interview_committee_members%rowtype;
begin
  v_access:=app_private.lookup_interview_committee_token(p_token);
  select * into v_leader from app_private.interview_committee_members where id=(v_access->>'memberId')::uuid;
  if not v_leader.is_leader then raise exception 'Only the interview leader can schedule the interview'; end if;
  return app_private.apply_interview_schedule(v_leader.committee_id,p_payload,null,v_leader.id);
end;
$$;

create or replace function app_private.server_leader_save_interview_question_plan(p_token text,p_assignments jsonb)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare v_access jsonb; v_leader app_private.interview_committee_members%rowtype;
begin
  v_access:=app_private.lookup_interview_committee_token(p_token);
  select * into v_leader from app_private.interview_committee_members where id=(v_access->>'memberId')::uuid;
  if not v_leader.is_leader then raise exception 'Only the interview leader can update the question plan'; end if;
  return app_private.apply_interview_question_plan(v_leader.committee_id,p_assignments,null,v_leader.id);
end;
$$;

create or replace function app_private.server_leader_update_interview_checklist(p_token text,p_key text,p_value boolean)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare v_access jsonb; v_leader app_private.interview_committee_members%rowtype;
begin
  v_access:=app_private.lookup_interview_committee_token(p_token);
  select * into v_leader from app_private.interview_committee_members where id=(v_access->>'memberId')::uuid;
  if not v_leader.is_leader then raise exception 'Only the interview leader can update the interview checklist'; end if;
  return app_private.apply_interview_checklist_item(v_leader.committee_id,p_key,p_value,null,v_leader.id);
end;
$$;

create or replace function app_private.server_leader_start_interview(p_token text)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare v_access jsonb; v_leader app_private.interview_committee_members%rowtype;
begin
  v_access:=app_private.lookup_interview_committee_token(p_token);
  select * into v_leader from app_private.interview_committee_members where id=(v_access->>'memberId')::uuid;
  if not v_leader.is_leader then raise exception 'Only the interview leader can start the interview workspace'; end if;
  return app_private.begin_interview_session(v_leader.committee_id,null,v_leader.id);
end;
$$;

create or replace function app_private.server_leader_complete_interview_discussion(p_token text)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare v_access jsonb; v_leader app_private.interview_committee_members%rowtype;
begin
  v_access:=app_private.lookup_interview_committee_token(p_token);
  select * into v_leader from app_private.interview_committee_members where id=(v_access->>'memberId')::uuid;
  if not v_leader.is_leader then raise exception 'Only the interview leader can complete the interview discussion'; end if;
  return app_private.complete_interview_discussion(v_leader.committee_id,null,v_leader.id);
end;
$$;

create or replace function app_private.sync_interview_session_from_committee()
returns trigger
language plpgsql
security definer
set search_path=''
as $$
begin
  if old.status is distinct from new.status then
    if new.status='ready' then
      update app_private.interview_sessions
      set status=case when scheduled_at is not null then 'scheduled' else 'draft' end,updated_at=now()
      where committee_id=new.id and status='draft';
    elsif new.status='draft' then
      update app_private.interview_sessions
      set status='draft',updated_at=now()
      where committee_id=new.id and status='scheduled';
    elsif new.status='cancelled' then
      update app_private.interview_sessions
      set status='cancelled',cancelled_at=coalesce(cancelled_at,now()),updated_at=now()
      where committee_id=new.id and status not in ('discussion_complete','cancelled');
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_interview_committee_sync_session on app_private.interview_committees;
create trigger trg_interview_committee_sync_session
after update of status on app_private.interview_committees
for each row execute function app_private.sync_interview_session_from_committee();

-- Add the workspace to the existing token-scoped committee portal context.
create or replace function app_private.server_interview_committee_context(p_token text)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
  v_access jsonb;
  v_member app_private.interview_committee_members%rowtype;
  v_committee app_private.interview_committees%rowtype;
  v_packet app_private.credential_packets%rowtype;
  v_members jsonb;
begin
  v_access:=app_private.lookup_interview_committee_token(p_token);
  select * into v_member from app_private.interview_committee_members where id=(v_access->>'memberId')::uuid;
  select * into v_committee from app_private.interview_committees where id=v_member.committee_id;
  select * into v_packet from app_private.credential_packets where id=v_committee.packet_id;

  if v_member.is_leader then
    v_members:=app_private.interview_committee_members_json(v_committee.id);
  else
    select coalesce(jsonb_agg(jsonb_build_object(
      'memberId',m.id,'name',m.name,'email','', 'phone',null,
      'isLeader',m.is_leader,'isRegionalBoardMember',m.is_regional_board_member,
      'isOpenBibleCredentialedMinister',m.is_open_bible_credentialed_minister,
      'isLocalOrApplicantChurch',m.is_local_or_applicant_church,
      'additionalRoleLabel',m.additional_role_label,'qualificationNote',null,
      'linkedUserId',null,'status',m.status,'addedVia',m.added_via,'createdAt',m.created_at,
      'accessActive',false,'accessExpiresAt',null
    ) order by m.is_leader desc,m.created_at),'[]'::jsonb) into v_members
    from app_private.interview_committee_members m
    where m.committee_id=v_committee.id and m.status='active';
  end if;

  return jsonb_build_object(
    'member',jsonb_build_object('memberId',v_member.id,'name',v_member.name,'email',v_member.email,'isLeader',v_member.is_leader),
    'committee',jsonb_build_object(
      'committeeId',v_committee.id,'status',v_committee.status,'packetVersion',v_packet.version,
      'packetStatus',v_packet.status,'readyAt',v_committee.ready_at
    ),
    'validation',app_private.interview_committee_validation(v_committee.id),
    'members',v_members,
    'packet',case when v_member.is_leader or v_committee.status in ('ready','in_progress') then jsonb_build_object(
      'packetId',v_packet.id,'applicationId',v_packet.application_id,'packetType',v_packet.packet_type,
      'version',v_packet.version,'status',v_packet.status,'ready',v_packet.ready,
      'createdAt',v_packet.created_at,'snapshot',v_packet.snapshot
    ) else null end,
    'workspace',app_private.interview_workspace_json(v_committee.id,false),
    'expiresAt',v_access->>'expiresAt'
  );
end;
$$;

-- Authenticated staff wrappers.
create or replace function public.current_staff_interview_workspace(p_application_id uuid)
returns jsonb language sql stable set search_path=''
as $$ select app_private.current_staff_interview_workspace(p_application_id); $$;

create or replace function public.save_staff_interview_schedule(p_application_id uuid,p_payload jsonb)
returns jsonb language sql set search_path=''
as $$ select app_private.save_staff_interview_schedule(p_application_id,p_payload); $$;

create or replace function public.save_staff_interview_applicant_prep(p_application_id uuid,p_payload jsonb)
returns jsonb language sql set search_path=''
as $$ select app_private.save_staff_interview_applicant_prep(p_application_id,p_payload); $$;

create or replace function public.save_staff_interview_question_plan(p_application_id uuid,p_assignments jsonb)
returns jsonb language sql set search_path=''
as $$ select app_private.save_staff_interview_question_plan(p_application_id,p_assignments); $$;

create or replace function public.update_staff_interview_checklist(p_application_id uuid,p_key text,p_value boolean)
returns jsonb language sql set search_path=''
as $$ select app_private.update_staff_interview_checklist(p_application_id,p_key,p_value); $$;

create or replace function public.start_staff_interview(p_application_id uuid)
returns jsonb language sql set search_path=''
as $$ select app_private.start_staff_interview(p_application_id); $$;

create or replace function public.complete_staff_interview_discussion(p_application_id uuid)
returns jsonb language sql set search_path=''
as $$ select app_private.complete_staff_interview_discussion(p_application_id); $$;

-- Service-only token portal wrappers.
create or replace function public.server_leader_save_interview_schedule(p_token text,p_payload jsonb)
returns jsonb language sql set search_path=''
as $$ select app_private.server_leader_save_interview_schedule(p_token,p_payload); $$;

create or replace function public.server_leader_save_interview_question_plan(p_token text,p_assignments jsonb)
returns jsonb language sql set search_path=''
as $$ select app_private.server_leader_save_interview_question_plan(p_token,p_assignments); $$;

create or replace function public.server_leader_update_interview_checklist(p_token text,p_key text,p_value boolean)
returns jsonb language sql set search_path=''
as $$ select app_private.server_leader_update_interview_checklist(p_token,p_key,p_value); $$;

create or replace function public.server_leader_start_interview(p_token text)
returns jsonb language sql set search_path=''
as $$ select app_private.server_leader_start_interview(p_token); $$;

create or replace function public.server_leader_complete_interview_discussion(p_token text)
returns jsonb language sql set search_path=''
as $$ select app_private.server_leader_complete_interview_discussion(p_token); $$;

revoke all on function app_private.interview_workspace_guidance() from public;
revoke all on function app_private.ensure_interview_session(uuid,uuid,uuid) from public;
revoke all on function app_private.interview_workspace_json(uuid,boolean) from public;
revoke all on function app_private.staff_can_update_interview_applicant_prep(uuid) from public;
revoke all on function app_private.current_staff_interview_workspace(uuid) from public;
revoke all on function app_private.apply_interview_schedule(uuid,jsonb,uuid,uuid) from public;
revoke all on function app_private.apply_interview_applicant_prep(uuid,jsonb,uuid) from public;
revoke all on function app_private.apply_interview_question_plan(uuid,jsonb,uuid,uuid) from public;
revoke all on function app_private.apply_interview_checklist_item(uuid,text,boolean,uuid,uuid) from public;
revoke all on function app_private.begin_interview_session(uuid,uuid,uuid) from public;
revoke all on function app_private.complete_interview_discussion(uuid,uuid,uuid) from public;
revoke all on function app_private.save_staff_interview_schedule(uuid,jsonb) from public;
revoke all on function app_private.save_staff_interview_applicant_prep(uuid,jsonb) from public;
revoke all on function app_private.save_staff_interview_question_plan(uuid,jsonb) from public;
revoke all on function app_private.update_staff_interview_checklist(uuid,text,boolean) from public;
revoke all on function app_private.start_staff_interview(uuid) from public;
revoke all on function app_private.complete_staff_interview_discussion(uuid) from public;
revoke all on function app_private.server_leader_save_interview_schedule(text,jsonb) from public;
revoke all on function app_private.server_leader_save_interview_question_plan(text,jsonb) from public;
revoke all on function app_private.server_leader_update_interview_checklist(text,text,boolean) from public;
revoke all on function app_private.server_leader_start_interview(text) from public;
revoke all on function app_private.server_leader_complete_interview_discussion(text) from public;
revoke all on function app_private.server_interview_committee_context(text) from public,anon,authenticated;

grant execute on function app_private.current_staff_interview_workspace(uuid) to authenticated;
grant execute on function app_private.save_staff_interview_schedule(uuid,jsonb) to authenticated;
grant execute on function app_private.save_staff_interview_applicant_prep(uuid,jsonb) to authenticated;
grant execute on function app_private.save_staff_interview_question_plan(uuid,jsonb) to authenticated;
grant execute on function app_private.update_staff_interview_checklist(uuid,text,boolean) to authenticated;
grant execute on function app_private.start_staff_interview(uuid) to authenticated;
grant execute on function app_private.complete_staff_interview_discussion(uuid) to authenticated;

grant execute on function app_private.server_leader_save_interview_schedule(text,jsonb) to service_role;
grant execute on function app_private.server_leader_save_interview_question_plan(text,jsonb) to service_role;
grant execute on function app_private.server_leader_update_interview_checklist(text,text,boolean) to service_role;
grant execute on function app_private.server_leader_start_interview(text) to service_role;
grant execute on function app_private.server_leader_complete_interview_discussion(text) to service_role;
grant execute on function app_private.server_interview_committee_context(text) to service_role;

revoke all on function public.current_staff_interview_workspace(uuid) from public,anon;
revoke all on function public.save_staff_interview_schedule(uuid,jsonb) from public,anon;
revoke all on function public.save_staff_interview_applicant_prep(uuid,jsonb) from public,anon;
revoke all on function public.save_staff_interview_question_plan(uuid,jsonb) from public,anon;
revoke all on function public.update_staff_interview_checklist(uuid,text,boolean) from public,anon;
revoke all on function public.start_staff_interview(uuid) from public,anon;
revoke all on function public.complete_staff_interview_discussion(uuid) from public,anon;
grant execute on function public.current_staff_interview_workspace(uuid) to authenticated;
grant execute on function public.save_staff_interview_schedule(uuid,jsonb) to authenticated;
grant execute on function public.save_staff_interview_applicant_prep(uuid,jsonb) to authenticated;
grant execute on function public.save_staff_interview_question_plan(uuid,jsonb) to authenticated;
grant execute on function public.update_staff_interview_checklist(uuid,text,boolean) to authenticated;
grant execute on function public.start_staff_interview(uuid) to authenticated;
grant execute on function public.complete_staff_interview_discussion(uuid) to authenticated;

revoke all on function public.server_leader_save_interview_schedule(text,jsonb) from public,anon,authenticated;
revoke all on function public.server_leader_save_interview_question_plan(text,jsonb) from public,anon,authenticated;
revoke all on function public.server_leader_update_interview_checklist(text,text,boolean) from public,anon,authenticated;
revoke all on function public.server_leader_start_interview(text) from public,anon,authenticated;
revoke all on function public.server_leader_complete_interview_discussion(text) from public,anon,authenticated;
grant execute on function public.server_leader_save_interview_schedule(text,jsonb) to service_role;
grant execute on function public.server_leader_save_interview_question_plan(text,jsonb) to service_role;
grant execute on function public.server_leader_update_interview_checklist(text,text,boolean) to service_role;
grant execute on function public.server_leader_start_interview(text) to service_role;
grant execute on function public.server_leader_complete_interview_discussion(text) to service_role;
