-- Who We Are curriculum correction from Pathwright reference screenshots (2026-11-03).
-- Keep the existing 2026.1 assigned version and all completion records.
-- Hide the redundant welcome step and move its orientation introduction to lesson one.
-- The three lessons correspond to the first of three New Ministers Orientation parts.
do $$
declare
  v_id uuid;
  v_first uuid;
  v_believe uuid;
begin
  select id into v_id from public.pathway_versions
  where version_label='2026.1' and revision_number=2 and status='published';
  if v_id is null then
    raise exception 'Published Pathway 2026.1 revision 2 not found';
  end if;

  update public.pathway_steps st set is_enabled=false,updated_at=now()
  from public.pathway_sections ps
  where st.pathway_section_id=ps.id and ps.pathway_version_id=v_id
    and ps.section_key='orientation_who_we_are'
    and st.step_key='new_minister_orientation';

  select st.id into v_first
  from public.pathway_steps st join public.pathway_sections ps
    on ps.id=st.pathway_section_id
  where ps.pathway_version_id=v_id and ps.section_key='orientation_who_we_are'
    and st.step_key='mission_vision_values';
  if v_first is null then raise exception 'Mission, Vision and Values lesson not found'; end if;

  if not exists(
    select 1 from public.pathway_step_blocks b
    where b.pathway_step_id=v_first and b.block_type='video'
      and b.content->>'url'='https://youtu.be/EQcw7J2Ewgw'
      and b.archived_at is null
  ) then
    -- Two hops avoid transient collisions with the unique step/sort index.
    update public.pathway_step_blocks
      set sort_order=sort_order+1000
    where pathway_step_id=v_first and archived_at is null;
    update public.pathway_step_blocks
      set sort_order=sort_order-960
    where pathway_step_id=v_first and archived_at is null;
    insert into public.pathway_step_blocks(pathway_step_id,block_type,content,sort_order)
    values
      (v_first,'paragraph',jsonb_build_object('text',
        'Now that you have applied for ministerial credentials, we invite you to complete the New Ministers Orientation. The purpose of this course is to familiarize you with Open Bible Churches — Who We Are, How We Function, and How We Minister.'),10),
      (v_first,'paragraph',jsonb_build_object('text',
        'This orientation consists of nine videos, each 20 minutes or shorter, followed by brief verification questions. Thank you for getting to know Open Bible Churches!'),20),
      (v_first,'video',jsonb_build_object('url','https://youtu.be/EQcw7J2Ewgw',
        'label','Mission, Vision & Values Orientation'),30);
  end if;

  update public.pathway_steps st set
    step_type='video',
    description='Part 1 · Who We Are. Watch the Mission, Vision & Values orientation and complete the brief lesson questions.',
    updated_at=now()
  where st.id=v_first;

  -- Retain the We Believe video, with the optional official book resource
  -- introduced in the historical Pathwright content.
  select st.id into v_believe
  from public.pathway_steps st join public.pathway_sections ps
    on ps.id=st.pathway_section_id
  where ps.pathway_version_id=v_id and ps.section_key='orientation_who_we_are'
    and st.step_key='we_believe';
  if v_believe is null then raise exception 'We Believe orientation lesson not found'; end if;
  if not exists(
    select 1 from public.pathway_step_blocks b
    where b.pathway_step_id=v_believe and b.block_type='link'
      and b.content->>'url'='https://www.openbible.org/resources/training-materials/we-believe'
      and b.archived_at is null
  ) then
    update public.pathway_step_blocks
       set sort_order=sort_order+1000
     where pathway_step_id=v_believe and archived_at is null;
    update public.pathway_step_blocks
       set sort_order=sort_order-960
     where pathway_step_id=v_believe and archived_at is null;
    insert into public.pathway_step_blocks(pathway_step_id,block_type,content,sort_order)
    values
      (v_believe,'paragraph',jsonb_build_object('text',
        'WE BELIEVE: Core Truths for Christian Living is a resource for pastors, leaders, members, and new believers to explore the foundational doctrines reflected in Open Bible’s Statement of Faith.'),10),
      (v_believe,'link',jsonb_build_object(
        'url','https://www.openbible.org/resources/training-materials/we-believe',
        'label','Learn more about the optional WE BELIEVE book'),20);
  end if;
end;
$$;

-- Private quiz questions and answer keys. Neither the correct choices nor an
-- applicant's written answers are exposed via direct table access or public content blocks.
create table if not exists app_private.pathway_lesson_quizzes(
  pathway_version_id uuid not null references public.pathway_versions(id) on delete cascade,
  section_key text not null,
  step_key text not null,
  questions jsonb not null check (jsonb_typeof(questions)='array'),
  updated_at timestamptz not null default now(),
  primary key(pathway_version_id,section_key,step_key)
);
alter table app_private.pathway_lesson_quizzes enable row level security;
revoke all on app_private.pathway_lesson_quizzes from public,anon,authenticated;

create table if not exists app_private.applicant_lesson_quiz_answers(
  application_id uuid not null references public.credential_applications(id) on delete cascade,
  section_key text not null,
  step_key text not null,
  answers jsonb not null default '{}'::jsonb check (jsonb_typeof(answers)='object'),
  passed boolean not null default false,
  attempts integer not null default 0 check(attempts>=0),
  passed_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key(application_id,section_key,step_key)
);
alter table app_private.applicant_lesson_quiz_answers enable row level security;
revoke all on app_private.applicant_lesson_quiz_answers from public,anon,authenticated;

-- All objective answer keys below come from the user's Pathwright screenshots.
-- Required written responses are saved for the applicant's record but are not
-- automatically judged doctrinally correct.
insert into app_private.pathway_lesson_quizzes(pathway_version_id,section_key,step_key,questions)
select v.id,'orientation_who_we_are','mission_vision_values',
$json$[
 {"id":"mission_components","type":"multi_select","prompt":"Which three are the primary components of Open Bible Churches' mission?","options":[
   {"id":"disciples","label":"Making disciples"},
   {"id":"leaders","label":"Developing leaders"},
   {"id":"missionaries","label":"Sending missionaries"},
   {"id":"churches","label":"Multiply churches"},
   {"id":"disaster","label":"Providing disaster relief"}
 ],"correct":["disciples","leaders","churches"]},
 {"id":"mission_example","type":"open_response","prompt":"Choose one of the mission components, and describe some of the ways Open Bible is fulfilling it."}
]$json$::jsonb
from public.pathway_versions v
where v.version_label='2026.1' and v.revision_number=2 and v.status='published'
on conflict(pathway_version_id,section_key,step_key)
do update set questions=excluded.questions,updated_at=now();

insert into app_private.pathway_lesson_quizzes(pathway_version_id,section_key,step_key,questions)
select v.id,'orientation_who_we_are','heritage_horizons',
$json$[
 {"id":"early_distinctives","type":"multi_select","prompt":"Which are some of the distinctives that characterized the early years of Open Bible Churches?","options":[
   {"id":"spirit","label":"Being led by the Spirit"},
   {"id":"planting","label":"Planting Churches"},
   {"id":"missions","label":"Engaging in global missions"},
   {"id":"women","label":"Endorsing women in ministry"},
   {"id":"poor","label":"Feeding the poor"}
 ],"correct":["spirit","planting","missions","women"]}
]$json$::jsonb
from public.pathway_versions v
where v.version_label='2026.1' and v.revision_number=2 and v.status='published'
on conflict(pathway_version_id,section_key,step_key)
do update set questions=excluded.questions,updated_at=now();

insert into app_private.pathway_lesson_quizzes(pathway_version_id,section_key,step_key,questions)
select v.id,'orientation_who_we_are','we_believe',
$json$[
 {"id":"belief_tenets","type":"single_select","prompt":"Which are tenets featured in We Believe: Core Truths for Christian Living?","options":[
   {"id":"bible","label":"The Bible; God; Jesus Christ; the Holy Spirit"},
   {"id":"word","label":"His World; The Church; Community Life"},
   {"id":"end","label":"Next Things (Christ’s Second Coming; Final judgment; Heaven and Hell)"},
   {"id":"salvation","label":"Salvation; Sanctification; Water baptism; Communion"},
   {"id":"spirit","label":"Baptism in the Holy Spirit; Spirit-filled Life; Divine healing"},
   {"id":"commission","label":"Our Great Commission"},
   {"id":"all","label":"All of the Above"}
 ],"correct":"all"},
 {"id":"culture_response","type":"open_response","prompt":"How do these tenets stand out in stark contrast to current cultural assumptions?"}
]$json$::jsonb
from public.pathway_versions v
where v.version_label='2026.1' and v.revision_number=2 and v.status='published'
on conflict(pathway_version_id,section_key,step_key)
do update set questions=excluded.questions,updated_at=now();

-- The caller must own the active applicant account. Only sanitized question
-- text and options are exposed; 'correct' values remain inside app_private.
create or replace function app_private.current_applicant_lesson_quiz(
  p_section_key text,p_step_key text
) returns jsonb
language plpgsql stable security definer set search_path=''
as $$
declare
  v_app_id uuid;
  v_version uuid;
  v_questions jsonb;
  v_public jsonb;
  v_answers jsonb;
  v_passed boolean;
begin
  if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
  v_app_id:=app_private.current_applicant_pathway_application();
  if v_app_id is null then raise exception 'Active application required'; end if;
  select a.pathway_version_id into v_version
    from public.credential_applications a where a.id=v_app_id;

  select q.questions into v_questions
  from app_private.pathway_lesson_quizzes q
  join public.pathway_sections ps
    on ps.pathway_version_id=q.pathway_version_id
   and ps.section_key=q.section_key and ps.is_enabled and ps.archived_at is null
  join public.pathway_steps st
    on st.pathway_section_id=ps.id and st.step_key=q.step_key
   and st.is_enabled and st.archived_at is null
   and st.owner_kind in ('applicant','shared')
  where q.pathway_version_id=v_version
    and q.section_key=p_section_key and q.step_key=p_step_key;
  if v_questions is null then return null; end if;

  select coalesce(jsonb_agg(q.question-'correct' order by q.ord),'[]'::jsonb)
    into v_public
    from jsonb_array_elements(v_questions) with ordinality as q(question,ord);

  select answers,passed into v_answers,v_passed
    from app_private.applicant_lesson_quiz_answers
   where application_id=v_app_id and section_key=p_section_key and step_key=p_step_key;
  return jsonb_build_object(
    'questions',coalesce(v_public,'[]'::jsonb),
    'answers',coalesce(v_answers,'{}'::jsonb),
    'passed',coalesce(v_passed,false)
  );
end;
$$;
revoke all on function app_private.current_applicant_lesson_quiz(text,text)
  from public,anon,authenticated;
grant execute on function app_private.current_applicant_lesson_quiz(text,text) to authenticated;

create or replace function public.current_applicant_lesson_quiz(
  p_section_key text,p_step_key text
) returns jsonb
language sql stable security invoker set search_path=''
as $$
  select app_private.current_applicant_lesson_quiz(p_section_key,p_step_key);
$$;
revoke all on function public.current_applicant_lesson_quiz(text,text) from public,anon;
grant execute on function public.current_applicant_lesson_quiz(text,text) to authenticated;

-- Answer and grade in one transaction. Passage completion is recorded
-- atomically and only after *every* objective answer is correct and each
-- written prompt has a meaningful response. Incorrect attempts are retained.
create or replace function app_private.submit_applicant_lesson_quiz(
  p_section_key text,p_step_key text,p_answers jsonb
) returns jsonb
language plpgsql security definer set search_path=''
as $$
declare
  v_app_id uuid;
  v_version uuid;
  v_person uuid;
  v_quiz jsonb;
  v_section_id uuid;
  v_sort_order integer;
  v_question jsonb;
  v_answer jsonb;
  v_clean jsonb:='{}'::jsonb;
  v_wrong jsonb:='[]'::jsonb;
  v_missing jsonb:='[]'::jsonb;
  v_expected text[];
  v_selected text[];
  v_id text;
  v_kind text;
  v_pass boolean;
  v_prior_pass boolean:=false;
begin
  if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
  if p_answers is null or jsonb_typeof(p_answers)<>'object' or
     length(p_answers::text)>16000 then raise exception 'Invalid lesson responses'; end if;
  v_app_id:=app_private.current_applicant_pathway_application();
  if v_app_id is null then raise exception 'Active application required'; end if;
  select a.pathway_version_id,a.person_id into v_version,v_person
  from public.credential_applications a where a.id=v_app_id;

  select q.questions,ps.id,st.sort_order into v_quiz,v_section_id,v_sort_order
  from app_private.pathway_lesson_quizzes q
  join public.pathway_sections ps on ps.pathway_version_id=q.pathway_version_id
    and ps.section_key=q.section_key and ps.is_enabled and ps.archived_at is null
  join public.pathway_steps st on st.pathway_section_id=ps.id
    and st.step_key=q.step_key and st.is_enabled and st.archived_at is null
    and st.owner_kind in ('applicant','shared')
  where q.pathway_version_id=v_version
    and q.section_key=p_section_key and q.step_key=p_step_key;
  if v_quiz is null then raise exception 'Lesson questions not available'; end if;

  if exists(
    select 1 from public.pathway_steps prior
    where prior.pathway_section_id=v_section_id and prior.sort_order<v_sort_order
      and prior.is_enabled and prior.archived_at is null
      and prior.owner_kind in ('applicant','shared')
      and not exists(
        select 1 from public.applicant_pathway_step_progress pr
        where pr.application_id=v_app_id
          and pr.section_key=p_section_key and pr.step_key=prior.step_key
          and pr.status='complete'
      )
  ) then raise exception 'Complete the previous orientation lesson before continuing'; end if;

  select passed into v_prior_pass
  from app_private.applicant_lesson_quiz_answers
  where application_id=v_app_id and section_key=p_section_key and step_key=p_step_key;
  if coalesce(v_prior_pass,false) then
    return jsonb_build_object('passed',true,'alreadyComplete',true,'incorrect','[]'::jsonb);
  end if;

  for v_question in select value from jsonb_array_elements(v_quiz) loop
    v_id:=v_question->>'id';
    v_kind:=v_question->>'type';
    v_answer:=p_answers->v_id;
    if v_id is null or length(v_id)>100 then raise exception 'Invalid quiz definition'; end if;
    if v_kind='multi_select' then
      if coalesce(jsonb_typeof(v_answer),'')<>'array' or jsonb_array_length(v_answer)>20 then
        v_wrong:=v_wrong||jsonb_build_array(v_id);
      else
        select coalesce(array_agg(distinct x.option order by x.option),array[]::text[])
          into v_selected from jsonb_array_elements_text(v_answer) x(option);
        select coalesce(array_agg(distinct x.option order by x.option),array[]::text[])
          into v_expected from jsonb_array_elements_text(v_question->'correct') x(option);
        if v_selected is distinct from v_expected
          or cardinality(v_selected)<>jsonb_array_length(v_answer)
        then v_wrong:=v_wrong||jsonb_build_array(v_id); end if;
        v_clean:=v_clean||jsonb_build_object(v_id,v_answer);
      end if;
    elsif v_kind='single_select' then
      if jsonb_typeof(v_answer)<>'string' or
        v_answer#>>'{}' is distinct from v_question->>'correct' then
        v_wrong:=v_wrong||jsonb_build_array(v_id);
      end if;
      if jsonb_typeof(v_answer)='string' then
        v_clean:=v_clean||jsonb_build_object(v_id,v_answer);
      end if;
    elsif v_kind='open_response' then
      if coalesce(jsonb_typeof(v_answer),'')<>'string' or
        char_length(trim(v_answer#>>'{}'))<12 then
        v_missing:=v_missing||jsonb_build_array(v_id);
      elsif char_length(v_answer#>>'{}')>4000 then
        raise exception 'Written response is too long';
      end if;
      if jsonb_typeof(v_answer)='string' then
        v_clean:=v_clean||jsonb_build_object(v_id,v_answer);
      end if;
    else raise exception 'Unsupported quiz question type'; end if;
  end loop;
  v_pass:=jsonb_array_length(v_wrong)=0 and jsonb_array_length(v_missing)=0;

  insert into app_private.applicant_lesson_quiz_answers
    (application_id,section_key,step_key,answers,passed,attempts,passed_at,updated_at)
  values(v_app_id,p_section_key,p_step_key,v_clean,v_pass,1,
    case when v_pass then now() else null end,now())
  on conflict(application_id,section_key,step_key) do update set
    answers=excluded.answers,passed=excluded.passed,
    attempts=app_private.applicant_lesson_quiz_answers.attempts+1,
    passed_at=excluded.passed_at,updated_at=now();

  if v_pass then
    insert into public.applicant_pathway_step_progress
      (application_id,section_key,step_key,status,completed_by,completed_at,updated_at)
    values(v_app_id,p_section_key,p_step_key,'complete',(select auth.uid()),now(),now())
    on conflict(application_id,section_key,step_key) do nothing;
    insert into public.audit_events(person_id,application_id,actor_user_id,action,details)
      values(v_person,v_app_id,(select auth.uid()),'pathway_lesson_quiz_passed',
        jsonb_build_object('section_key',p_section_key,'step_key',p_step_key));
  end if;
  return jsonb_build_object('passed',v_pass,'incorrect',v_wrong,'missing',v_missing);
end;
$$;
revoke all on function app_private.submit_applicant_lesson_quiz(text,text,jsonb)
  from public,anon,authenticated;
grant execute on function app_private.submit_applicant_lesson_quiz(text,text,jsonb) to authenticated;

create or replace function public.submit_applicant_lesson_quiz(
  p_section_key text,p_step_key text,p_answers jsonb
) returns jsonb
language sql security invoker set search_path=''
as $$
  select app_private.submit_applicant_lesson_quiz(p_section_key,p_step_key,p_answers);
$$;
revoke all on function public.submit_applicant_lesson_quiz(text,text,jsonb) from public,anon;
grant execute on function public.submit_applicant_lesson_quiz(text,text,jsonb) to authenticated;

-- Defense in depth: the older generic "mark complete" RPC cannot bypass an
-- assigned quiz. Previously completed lessons remain completed without reset.
create or replace function app_private.guard_lesson_quiz_completion()
returns trigger
language plpgsql security definer set search_path=''
as $$
declare v_version uuid;
begin
  if TG_OP='UPDATE' and OLD.status='complete' then return NEW; end if;
  select pathway_version_id into v_version
    from public.credential_applications where id=NEW.application_id;
  if exists(
    select 1 from app_private.pathway_lesson_quizzes q
    where q.pathway_version_id=v_version and q.section_key=NEW.section_key
      and q.step_key=NEW.step_key
  ) and not exists(
    select 1 from app_private.applicant_lesson_quiz_answers r
    where r.application_id=NEW.application_id
      and r.section_key=NEW.section_key and r.step_key=NEW.step_key and r.passed
  ) then raise exception 'Complete the lesson verification questions before continuing'; end if;
  return NEW;
end;
$$;
revoke all on function app_private.guard_lesson_quiz_completion()
  from public,anon,authenticated;

drop trigger if exists guard_lesson_quiz_completion
  on public.applicant_pathway_step_progress;
create trigger guard_lesson_quiz_completion
  before insert or update on public.applicant_pathway_step_progress
  for each row execute function app_private.guard_lesson_quiz_completion();
